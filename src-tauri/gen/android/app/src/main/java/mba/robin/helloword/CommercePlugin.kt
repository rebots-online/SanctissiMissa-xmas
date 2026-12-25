package mba.robin.helloword

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.PurchaseParams
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.PurchasesConfiguration
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.interfaces.GetStoreProductsCallback
import com.revenuecat.purchases.interfaces.PurchaseCallback
import com.revenuecat.purchases.interfaces.ReceiveCustomerInfoCallback
import com.revenuecat.purchases.models.PurchaseState
import com.revenuecat.purchases.models.StoreProduct
import com.revenuecat.purchases.models.StoreTransaction
import java.util.concurrent.atomic.AtomicBoolean

@InvokeArg
class ConfigureArgs {
    var apiKey: String = ""
}

@InvokeArg
class GetOffersArgs {
    var productIds: List<String> = emptyList()
}

@InvokeArg
class PurchaseArgs {
    var productId: String = ""
}

/**
 * Anonymous Google Play Billing Tauri 2 Android Plugin for SanctissiMissa v3.0 (Decision D-v3-08).
 *
 * Registered from Rust via `api.register_android_plugin("mba.robin.helloword", "CommercePlugin")`.
 * Wraps the RevenueCat Android SDK (9.29.1) in anonymous mode — zero sign-in wall required.
 * Supports non-consumable single-book/bundle products (INAPP), optional subscriptions (SUBS),
 * and Google Play Restore Purchases, with zero external web-checkout links inside the Play AAB.
 */
@TauriPlugin
class CommercePlugin(private val activity: Activity) : Plugin(activity) {

    private inner class Once { private val done = AtomicBoolean(false); fun run(block: () -> Unit) { if (done.compareAndSet(false, true)) block() } }

    data class OfferDto(
        val productId: String,
        val title: String,
        val priceString: String,
        val currencyCode: String,
        val productType: String,
    )

    data class PurchaseDto(
        val rcAppUserId: String,
        val productId: String,
        val activeEntitlements: List<String>,
        val cancelled: Boolean,
        val pending: Boolean,
    )

    data class RestoreDto(
        val rcAppUserId: String,
        val activeEntitlements: List<String>,
    )

    @Command
    fun configure(invoke: Invoke) {
        val settle = Once()
        val args = invoke.parseArgs(ConfigureArgs::class.java)
        val key = args.apiKey.trim()
        if (key.isEmpty()) {
            settle.run { invoke.reject("Google Play Billing API key is empty") }
            return
        }
        try {
            val rcAppUserId = configureAnonymous(key)
            val ret = JSObject()
            ret.put("rcAppUserId", rcAppUserId)
            settle.run { invoke.resolve(ret) }
        } catch (err: Exception) {
            settle.run { invoke.reject(err.message ?: "Failed to configure Google Play Billing") }
        }
    }

    @Command
    fun getOffers(invoke: Invoke) {
        val settle = Once()
        val args = invoke.parseArgs(GetOffersArgs::class.java)
        fetchOffers(
            args.productIds,
            onResult = { offers ->
                val arr = JSArray()
                for (o in offers) {
                    val obj = JSObject()
                    obj.put("productId", o.productId)
                    obj.put("title", o.title)
                    obj.put("priceString", o.priceString)
                    obj.put("currencyCode", o.currencyCode)
                    obj.put("productType", o.productType)
                    arr.put(obj)
                }
                val ret = JSObject()
                ret.put("offers", arr)
                settle.run { invoke.resolve(ret) }
            },
            onError = { msg -> settle.run { invoke.reject(msg) } },
        )
    }

    @Command
    fun purchase(invoke: Invoke) {
        val settle = Once()
        val args = invoke.parseArgs(PurchaseArgs::class.java)
        val productId = args.productId.trim()
        if (productId.isEmpty()) {
            settle.run { invoke.reject("Product ID is required") }
            return
        }
        purchaseProduct(
            productId,
            onResult = { dto ->
                val ents = JSArray()
                for (e in dto.activeEntitlements) ents.put(e)
                val ret = JSObject()
                ret.put("rcAppUserId", dto.rcAppUserId)
                ret.put("productId", dto.productId)
                ret.put("activeEntitlements", ents)
                ret.put("cancelled", dto.cancelled)
                ret.put("pending", dto.pending)
                settle.run { invoke.resolve(ret) }
            },
            onError = { msg -> settle.run { invoke.reject(msg) } },
        )
    }

    @Command
    fun restore(invoke: Invoke) {
        val settle = Once()
        restorePurchases(
            onResult = { dto ->
                val ents = JSArray()
                for (e in dto.activeEntitlements) ents.put(e)
                val ret = JSObject()
                ret.put("rcAppUserId", dto.rcAppUserId)
                ret.put("activeEntitlements", ents)
                settle.run { invoke.resolve(ret) }
            },
            onError = { msg -> settle.run { invoke.reject(msg) } },
        )
    }

    fun configureAnonymous(apiKey: String): String {
        if (!Purchases.isConfigured) {
            Purchases.configure(
                PurchasesConfiguration.Builder(activity.applicationContext, apiKey).build()
            )
        }
        return Purchases.sharedInstance.appUserID
    }

    fun fetchOffers(productIds: List<String>, onResult: (List<OfferDto>) -> Unit, onError: (String) -> Unit) {
        if (productIds.isEmpty()) {
            onResult(emptyList())
            return
        }
        Purchases.sharedInstance.getProducts(
            productIds,
            object : GetStoreProductsCallback {
                override fun onReceived(storeProducts: List<StoreProduct>) {
                    onResult(
                        storeProducts.map { product ->
                            OfferDto(
                                productId = product.id,
                                title = product.title,
                                priceString = product.price.formatted,
                                currencyCode = product.price.currencyCode,
                                productType = product.type.name.lowercase(),
                            )
                        }
                    )
                }

                override fun onError(error: PurchasesError) {
                    onError(error.message)
                }
            }
        )
    }

    fun purchaseProduct(
        productId: String,
        onResult: (PurchaseDto) -> Unit,
        onError: (String) -> Unit,
    ) {
        Purchases.sharedInstance.getProducts(
            listOf(productId),
            object : GetStoreProductsCallback {
                override fun onReceived(storeProducts: List<StoreProduct>) {
                    val product = storeProducts.firstOrNull()
                    if (product == null) {
                        onError("Product $productId is not currently active in Google Play")
                        return
                    }
                    val params = PurchaseParams.Builder(activity, product).build()
                    Purchases.sharedInstance.purchase(
                        params,
                        object : PurchaseCallback {
                            override fun onCompleted(storeTransaction: StoreTransaction, customerInfo: CustomerInfo) {
                                onResult(
                                    PurchaseDto(
                                        rcAppUserId = Purchases.sharedInstance.appUserID,
                                        productId = productId,
                                        activeEntitlements = customerInfo.entitlements.active.keys.sorted(),
                                        cancelled = false,
                                        pending = storeTransaction.purchaseState == PurchaseState.PENDING,
                                    )
                                )
                            }

                            override fun onError(error: PurchasesError, userCancelled: Boolean) {
                                if (userCancelled) {
                                    onResult(
                                        PurchaseDto(
                                            rcAppUserId = Purchases.sharedInstance.appUserID,
                                            productId = productId,
                                            activeEntitlements = emptyList(),
                                            cancelled = true,
                                            pending = false,
                                        )
                                    )
                                } else {
                                    onError(error.message)
                                }
                            }
                        }
                    )
                }

                override fun onError(error: PurchasesError) {
                    onError(error.message)
                }
            }
        )
    }

    fun restorePurchases(onResult: (RestoreDto) -> Unit, onError: (String) -> Unit) {
        Purchases.sharedInstance.restorePurchases(
            object : ReceiveCustomerInfoCallback {
                override fun onReceived(customerInfo: CustomerInfo) {
                    onResult(
                        RestoreDto(
                            rcAppUserId = Purchases.sharedInstance.appUserID,
                            activeEntitlements = customerInfo.entitlements.active.keys.sorted(),
                        )
                    )
                }

                override fun onError(error: PurchasesError) {
                    onError(error.message)
                }
            }
        )
    }
}
