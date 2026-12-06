package template

import (
	_ "embed"
)

//go:embed pages/DEPENDENCIES.json
var DEPENDENCIESjson []byte

//go:embed pages/THIRD_PARTY_NOTICES.txt
var THIRDPARTYNOTICEStxt []byte

//go:embed pages/appearance.js
var Appearancejs []byte

//go:embed pages/assets/Add-CRvUNAvJ.js
var AssetsAddCRvUNAvJjs []byte

//go:embed pages/assets/AddTorrentModal-PyQ_SF3W.js
var AssetsAddTorrentModalPyQSF3Wjs []byte

//go:embed pages/assets/Button-DALQN4Zf.js
var AssetsButtonDALQN4Zfjs []byte

//go:embed pages/assets/CacheMap-BKT9SK9U.js
var AssetsCacheMapBKT9SK9Ujs []byte

//go:embed pages/assets/Certificates-BvUZ9caS.js
var AssetsCertificatesBvUZ9caSjs []byte

//go:embed pages/assets/CommandPalette-DOALTEwY.js
var AssetsCommandPaletteDOALTEwYjs []byte

//go:embed pages/assets/Dashboard-CpzIPJMl.js
var AssetsDashboardCpzIPJMljs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-LiOR1MHy.js
var AssetsFlowDiagnosticsDrawerLiOR1MHyjs []byte

//go:embed pages/assets/FlowHealthPanel-Dncan-3T.js
var AssetsFlowHealthPanelDncan3Tjs []byte

//go:embed pages/assets/GstRuntimeStatus-gcnyyMFp.js
var AssetsGstRuntimeStatusgcnyyMFpjs []byte

//go:embed pages/assets/IntegrationSettings-COwgwguh.js
var AssetsIntegrationSettingsCOwgwguhjs []byte

//go:embed pages/assets/LANTest-D3Hvl0pr.js
var AssetsLANTestD3Hvl0prjs []byte

//go:embed pages/assets/MaintenancePanel-ABezPRHN.js
var AssetsMaintenancePanelABezPRHNjs []byte

//go:embed pages/assets/Modal-BlcW-X5Q.js
var AssetsModalBlcWX5Qjs []byte

//go:embed pages/assets/PhonePairingModal-Q3t0g-F7.js
var AssetsPhonePairingModalQ3t0gF7js []byte

//go:embed pages/assets/PlaybackLinks-Dz1eDTYy.js
var AssetsPlaybackLinksDz1eDTYyjs []byte

//go:embed pages/assets/PosterSearch-DUhxjg5a.js
var AssetsPosterSearchDUhxjg5ajs []byte

//go:embed pages/assets/RecentPlayback-DfU5SEcF.js
var AssetsRecentPlaybackDfU5SEcFjs []byte

//go:embed pages/assets/RecentSessions-C8z6pCkm.js
var AssetsRecentSessionsC8z6pCkmjs []byte

//go:embed pages/assets/SessionCard-h1EJDQSV.js
var AssetsSessionCardh1EJDQSVjs []byte

//go:embed pages/assets/Settings-C0f1BkbY.js
var AssetsSettingsC0f1BkbYjs []byte

//go:embed pages/assets/TorrentFilesDialog-CoZ2_eZ0.js
var AssetsTorrentFilesDialogCoZ2eZ0js []byte

//go:embed pages/assets/Torrents-BgxfU_nD.js
var AssetsTorrentsBgxfUnDjs []byte

//go:embed pages/assets/VideoPlayer-D6LJYZ4Q.js
var AssetsVideoPlayerD6LJYZ4Qjs []byte

//go:embed pages/assets/certificates-Cxtq0Hep.js
var AssetscertificatesCxtq0Hepjs []byte

//go:embed pages/assets/client-5nC5zTpw.js
var Assetsclient5nC5zTpwjs []byte

//go:embed pages/assets/createLucideIcon-I2O3k_i9.js
var AssetscreateLucideIconI2O3ki9js []byte

//go:embed pages/assets/format-B_YcZLV7.js
var AssetsformatBYcZLV7js []byte

//go:embed pages/assets/hls-D2SbReJ5.js
var AssetshlsD2SbReJ5js []byte

//go:embed pages/assets/index-B_feCxpA.js
var AssetsindexBfeCxpAjs []byte

//go:embed pages/assets/index-CHUyTS2l.css
var AssetsindexCHUyTS2lcss []byte

//go:embed pages/assets/integrations-r9sBPdpF.js
var Assetsintegrationsr9sBPdpFjs []byte

//go:embed pages/assets/mediaBase-BKSXSu7M.js
var AssetsmediaBaseBKSXSu7Mjs []byte

//go:embed pages/assets/queries-DCqREFPt.js
var AssetsqueriesDCqREFPtjs []byte

//go:embed pages/assets/redact-ie8nnS8E.js
var Assetsredactie8nnS8Ejs []byte

//go:embed pages/assets/rolldown-runtime-XKyaHtl9.js
var AssetsrolldownruntimeXKyaHtl9js []byte

//go:embed pages/assets/schemas-Ct8qkdL4.js
var AssetsschemasCt8qkdL4js []byte

//go:embed pages/assets/subtitles-C40jMbP2.js
var AssetssubtitlesC40jMbP2js []byte

//go:embed pages/assets/translation-Be06Ufqb.js
var AssetstranslationBe06Ufqbjs []byte

//go:embed pages/assets/translation-C906LfEA.js
var AssetstranslationC906LfEAjs []byte

//go:embed pages/assets/translation-D7vcn_21.js
var AssetstranslationD7vcn21js []byte

//go:embed pages/assets/translation-DXKVPmCw.js
var AssetstranslationDXKVPmCwjs []byte

//go:embed pages/assets/translation-DdDwQQU2.js
var AssetstranslationDdDwQQU2js []byte

//go:embed pages/assets/translation-NzRbUkxJ.js
var AssetstranslationNzRbUkxJjs []byte

//go:embed pages/assets/useQuery-CwjCYSbm.js
var AssetsuseQueryCwjCYSbmjs []byte

//go:embed pages/assets/viewed-aux-rI_Q.js
var AssetsviewedauxrIQjs []byte

//go:embed pages/browserconfig.xml
var Browserconfigxml []byte

//go:embed pages/dlnaicon-120.png
var Dlnaicon120png []byte

//go:embed pages/dlnaicon-48.png
var Dlnaicon48png []byte

//go:embed pages/favicon-16x16.png
var Favicon16x16png []byte

//go:embed pages/favicon-32x32.png
var Favicon32x32png []byte

//go:embed pages/favicon.ico
var Faviconico []byte

//go:embed pages/icon.png
var Iconpng []byte

//go:embed pages/index.html
var Indexhtml []byte

//go:embed pages/logo.png
var Logopng []byte

//go:embed pages/mstile-150x150.png
var Mstile150x150png []byte

//go:embed pages/site.webmanifest
var Sitewebmanifest []byte
