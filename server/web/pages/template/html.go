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

//go:embed pages/assets/Add-BG1t6vGG.js
var AssetsAddBG1t6vGGjs []byte

//go:embed pages/assets/AddTorrentModal-BXf43kT1.js
var AssetsAddTorrentModalBXf43kT1js []byte

//go:embed pages/assets/Button-DALQN4Zf.js
var AssetsButtonDALQN4Zfjs []byte

//go:embed pages/assets/CacheMap-Dj_rpJc2.js
var AssetsCacheMapDjrpJc2js []byte

//go:embed pages/assets/Certificates-Cqmsur_6.js
var AssetsCertificatesCqmsur6js []byte

//go:embed pages/assets/CommandPalette-COgI_pZW.js
var AssetsCommandPaletteCOgIpZWjs []byte

//go:embed pages/assets/Dashboard-BTV-G3D9.js
var AssetsDashboardBTVG3D9js []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-CB-zhZ0U.js
var AssetsFlowDiagnosticsDrawerCBzhZ0Ujs []byte

//go:embed pages/assets/FlowHealthPanel-BUJ6wuGL.js
var AssetsFlowHealthPanelBUJ6wuGLjs []byte

//go:embed pages/assets/GstRuntimeStatus-DOtCyUSl.js
var AssetsGstRuntimeStatusDOtCyUSljs []byte

//go:embed pages/assets/IntegrationSettings-YI-0P3wi.js
var AssetsIntegrationSettingsYI0P3wijs []byte

//go:embed pages/assets/LANTest-D48d5-E3.js
var AssetsLANTestD48d5E3js []byte

//go:embed pages/assets/MaintenancePanel-DnNG88Iv.js
var AssetsMaintenancePanelDnNG88Ivjs []byte

//go:embed pages/assets/Modal-Bb-KarxK.js
var AssetsModalBbKarxKjs []byte

//go:embed pages/assets/PhonePairingModal-BqYV5Yt1.js
var AssetsPhonePairingModalBqYV5Yt1js []byte

//go:embed pages/assets/PlaybackLinks-Dz1eDTYy.js
var AssetsPlaybackLinksDz1eDTYyjs []byte

//go:embed pages/assets/PosterSearch-DUhxjg5a.js
var AssetsPosterSearchDUhxjg5ajs []byte

//go:embed pages/assets/RecentPlayback-5lu58SGn.js
var AssetsRecentPlayback5lu58SGnjs []byte

//go:embed pages/assets/RecentSessions-Cx0MNOQn.js
var AssetsRecentSessionsCx0MNOQnjs []byte

//go:embed pages/assets/SessionCard-Dotyva0_.js
var AssetsSessionCardDotyva0js []byte

//go:embed pages/assets/Settings-72hKkxje.js
var AssetsSettings72hKkxjejs []byte

//go:embed pages/assets/TorrentFilesDialog-BS4RRVnt.js
var AssetsTorrentFilesDialogBS4RRVntjs []byte

//go:embed pages/assets/Torrents-D3qM2tBC.js
var AssetsTorrentsD3qM2tBCjs []byte

//go:embed pages/assets/VideoPlayer-CPdk35cp.js
var AssetsVideoPlayerCPdk35cpjs []byte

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

//go:embed pages/assets/index-BJPuXPIg.js
var AssetsindexBJPuXPIgjs []byte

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

//go:embed pages/assets/translation-1FCIs_kA.js
var Assetstranslation1FCIskAjs []byte

//go:embed pages/assets/translation-CbvkVnej.js
var AssetstranslationCbvkVnejjs []byte

//go:embed pages/assets/translation-D1Z9E9_1.js
var AssetstranslationD1Z9E91js []byte

//go:embed pages/assets/translation-De40053I.js
var AssetstranslationDe40053Ijs []byte

//go:embed pages/assets/translation-khL-FVKq.js
var AssetstranslationkhLFVKqjs []byte

//go:embed pages/assets/translation-ph5vpT2e.js
var Assetstranslationph5vpT2ejs []byte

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
