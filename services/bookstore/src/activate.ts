import { loadCatalog } from './catalog.ts';
import { loadConfig } from './config.ts';
import { exportPublicKeySpkiBase64 } from './signing.ts';

const config = loadConfig();
const catalog = loadCatalog(config.catalogPath);
console.log(
  JSON.stringify(
    {
      ok: true,
      editions: catalog.editions.length,
      bundles: catalog.bundles.length,
      offers: catalog.offers.length,
      allowAnonymousPlay: config.allowAnonymousPlay,
      editionPublicKey: {
        keyId: config.editionSigningKeyId,
        spkiBase64: exportPublicKeySpkiBase64(config.editionSigningPrivateKey),
      },
      licensePublicKey: {
        keyId: config.licenseSigningKeyId,
        spkiBase64: exportPublicKeySpkiBase64(config.licenseSigningPrivateKey),
      },
    },
    null,
    2,
  ),
);
