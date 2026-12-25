//! Anonymous Google Play Billing Tauri 2 command + Android PluginHandle bridge (v3.0, Decision D-v3-08).
//!
//! On Android (`target_os = "android"`), `commerce::init()` registers
//! `mba.robin.helloword.CommercePlugin` (backed by RevenueCat Android SDK 9.29.1)
//! via Tauri 2's mobile `PluginHandle`, and all `commerce_*` commands dispatch directly
//! to Kotlin via `run_mobile_plugin`. On desktop platforms, fails closed cleanly with
//! zero Play-only dependencies.

use serde::{Deserialize, Serialize};
use tauri::{plugin::TauriPlugin, AppHandle, Runtime};

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager};

#[cfg(target_os = "android")]
struct AndroidCommerceHandle<R: Runtime>(PluginHandle<R>);

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommerceConfigureRequest {
    pub api_key: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommerceConfigureResponse {
    pub rc_app_user_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommerceOffersRequest {
    pub product_ids: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommerceOffersEnvelope {
    pub offers: Vec<CommerceOffer>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommerceOffer {
    pub product_id: String,
    pub title: String,
    pub price_string: String,
    pub currency_code: String,
    pub product_type: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommercePurchaseRequest {
    pub product_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommercePurchaseResponse {
    pub rc_app_user_id: String,
    pub product_id: String,
    pub active_entitlements: Vec<String>,
    pub cancelled: bool,
    pub pending: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommerceRestoreResponse {
    pub rc_app_user_id: String,
    pub active_entitlements: Vec<String>,
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("commerce")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api.register_android_plugin("mba.robin.helloword", "CommercePlugin")?;
                app.manage(AndroidCommerceHandle(handle));
            }
            #[cfg(not(target_os = "android"))]
            {
                let _ = (app, api);
            }
            Ok(())
        })
        .build()
}

#[tauri::command]
pub fn commerce_configure(
    app: AppHandle,
    api_key: String,
) -> Result<CommerceConfigureResponse, String> {
    if api_key.trim().is_empty() {
        return Err("Google Play Billing API key is empty".into());
    }
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<AndroidCommerceHandle<tauri::Wry>>();
        handle
            .0
            .run_mobile_plugin("configure", CommerceConfigureRequest { api_key })
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Google Play Billing is only available on Android".into())
    }
}

#[tauri::command]
pub fn commerce_offers(
    app: AppHandle,
    product_ids: Vec<String>,
) -> Result<Vec<CommerceOffer>, String> {
    if product_ids.is_empty() {
        return Ok(Vec::new());
    }
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<AndroidCommerceHandle<tauri::Wry>>();
        let env: CommerceOffersEnvelope = handle
            .0
            .run_mobile_plugin("getOffers", CommerceOffersRequest { product_ids })
            .map_err(|e| e.to_string())?;
        Ok(env.offers)
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(Vec::new())
    }
}

#[tauri::command]
pub fn commerce_purchase(
    app: AppHandle,
    product_id: String,
) -> Result<CommercePurchaseResponse, String> {
    if product_id.trim().is_empty() {
        return Err("Product ID is required".into());
    }
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<AndroidCommerceHandle<tauri::Wry>>();
        handle
            .0
            .run_mobile_plugin("purchase", CommercePurchaseRequest { product_id })
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Google Play Billing purchases require the signed Android Play build".into())
    }
}

#[tauri::command]
pub fn commerce_restore(app: AppHandle) -> Result<CommerceRestoreResponse, String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<AndroidCommerceHandle<tauri::Wry>>();
        handle
            .0
            .run_mobile_plugin("restore", serde_json::json!({}))
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Google Play Billing restore requires the signed Android Play build".into())
    }
}
