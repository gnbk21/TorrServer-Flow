package template

import (
	_ "embed"
)

//go:embed pages/DEPENDENCIES.json
var DEPENDENCIESjson []byte

//go:embed pages/Manrope-LICENSE.txt
var ManropeLICENSEtxt []byte

//go:embed pages/THIRD_PARTY_NOTICES.txt
var THIRDPARTYNOTICEStxt []byte

//go:embed pages/appearance.js
var Appearancejs []byte

//go:embed pages/assets/About-3HIrfGHr.js
var AssetsAbout3HIrfGHrjs []byte

//go:embed pages/assets/Add-CxuMGtU3.js
var AssetsAddCxuMGtU3js []byte

//go:embed pages/assets/AddTorrentModal-KRwAFPCQ.js
var AssetsAddTorrentModalKRwAFPCQjs []byte

//go:embed pages/assets/CacheMap-D39zdXsy.js
var AssetsCacheMapD39zdXsyjs []byte

//go:embed pages/assets/CaptionPanel-DSLr6rpg.js
var AssetsCaptionPanelDSLr6rpgjs []byte

//go:embed pages/assets/CastButton-DJHZMKRG.js
var AssetsCastButtonDJHZMKRGjs []byte

//go:embed pages/assets/Certificates-BGbO7-K8.js
var AssetsCertificatesBGbO7K8js []byte

//go:embed pages/assets/CommandPalette-BiE_qLs4.js
var AssetsCommandPaletteBiEqLs4js []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-3Da7r7iA.js
var AssetsFlowDiagnosticsDrawer3Da7r7iAjs []byte

//go:embed pages/assets/FlowHealthPanel-Co9SH-ku.js
var AssetsFlowHealthPanelCo9SHkujs []byte

//go:embed pages/assets/FlowHistoricalChart-CpecdXNq.js
var AssetsFlowHistoricalChartCpecdXNqjs []byte

//go:embed pages/assets/GstRuntimeStatus-CgdarVtC.js
var AssetsGstRuntimeStatusCgdarVtCjs []byte

//go:embed pages/assets/Handoffs-DDzd9k4y.js
var AssetsHandoffsDDzd9k4yjs []byte

//go:embed pages/assets/IntegrationSettings-UsU3lU7K.js
var AssetsIntegrationSettingsUsU3lU7Kjs []byte

//go:embed pages/assets/LANTest-CeFhztOA.js
var AssetsLANTestCeFhztOAjs []byte

//go:embed pages/assets/MaintenancePanel-C4hHWxJs.js
var AssetsMaintenancePanelC4hHWxJsjs []byte

//go:embed pages/assets/Modal-BEZV0SOr.js
var AssetsModalBEZV0SOrjs []byte

//go:embed pages/assets/PhonePairingModal-CEeaBrie.js
var AssetsPhonePairingModalCEeaBriejs []byte

//go:embed pages/assets/PlaybackLinks-ppRip1gj.js
var AssetsPlaybackLinksppRip1gjjs []byte

//go:embed pages/assets/PosterSearch-xrqWPhCG.js
var AssetsPosterSearchxrqWPhCGjs []byte

//go:embed pages/assets/ProfilePlayer-DZ_vHzrZ.js
var AssetsProfilePlayerDZvHzrZjs []byte

//go:embed pages/assets/RecentSessions-pZt3yFrU.js
var AssetsRecentSessionspZt3yFrUjs []byte

//go:embed pages/assets/Series-lpkqWm-6.js
var AssetsSerieslpkqWm6js []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-B8Ms6m_E.js
var AssetsSessionCardB8Ms6mEjs []byte

//go:embed pages/assets/Settings-FnX7flSM.js
var AssetsSettingsFnX7flSMjs []byte

//go:embed pages/assets/SettingsSwitch-BmRO0gh6.js
var AssetsSettingsSwitchBmRO0gh6js []byte

//go:embed pages/assets/Television-g0RwrMGv.js
var AssetsTelevisiong0RwrMGvjs []byte

//go:embed pages/assets/TorrentFilesDialog-n0IU7NDr.js
var AssetsTorrentFilesDialogn0IU7NDrjs []byte

//go:embed pages/assets/Torrents-DxucstP_.js
var AssetsTorrentsDxucstPjs []byte

//go:embed pages/assets/autoCaptions-DAnwl3Vl.js
var AssetsautoCaptionsDAnwl3Vljs []byte

//go:embed pages/assets/certificates-QevjeZaa.js
var AssetscertificatesQevjeZaajs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnostics-CE6qGJoY.js
var AssetsdiagnosticsCE6qGJoYjs []byte

//go:embed pages/assets/diagnosticsModule-DWpNqXRe.js
var AssetsdiagnosticsModuleDWpNqXRejs []byte

//go:embed pages/assets/external-link-C5B7b3Wp.js
var AssetsexternallinkC5B7b3Wpjs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-CM9wAxb8.css
var AssetsindexCM9wAxb8css []byte

//go:embed pages/assets/index-pMWMDhYx.js
var AssetsindexpMWMDhYxjs []byte

//go:embed pages/assets/integrations-CXd9ZM_I.js
var AssetsintegrationsCXd9ZMIjs []byte

//go:embed pages/assets/mediaBase-Cpab0kQt.js
var AssetsmediaBaseCpab0kQtjs []byte

//go:embed pages/assets/profile-B76H3I-U.js
var AssetsprofileB76H3IUjs []byte

//go:embed pages/assets/qr-BWBGPIP1.js
var AssetsqrBWBGPIP1js []byte

//go:embed pages/assets/resolveArtwork-CKWCPjT4.js
var AssetsresolveArtworkCKWCPjT4js []byte

//go:embed pages/assets/subtitles-NIbotWyK.js
var AssetssubtitlesNIbotWyKjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-9SK6pUpW.js
var Assetstranslation9SK6pUpWjs []byte

//go:embed pages/assets/translation-BX_cncVs.js
var AssetstranslationBXcncVsjs []byte

//go:embed pages/assets/translation-C2f-AKAn.js
var AssetstranslationC2fAKAnjs []byte

//go:embed pages/assets/translation-CrPclK-b.js
var AssetstranslationCrPclKbjs []byte

//go:embed pages/assets/translation-CuhchMrK.js
var AssetstranslationCuhchMrKjs []byte

//go:embed pages/assets/translation-DquwvFuG.js
var AssetstranslationDquwvFuGjs []byte

//go:embed pages/assets/useMutation-CbS9B14H.js
var AssetsuseMutationCbS9B14Hjs []byte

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

//go:embed pages/flow-192.svg
var Flow192svg []byte

//go:embed pages/icon.png
var Iconpng []byte

//go:embed pages/index.html
var Indexhtml []byte

//go:embed pages/logo.png
var Logopng []byte

//go:embed pages/manrope-cyrillic-ext.woff2
var Manropecyrillicextwoff2 []byte

//go:embed pages/manrope-cyrillic.woff2
var Manropecyrillicwoff2 []byte

//go:embed pages/manrope-latin-ext.woff2
var Manropelatinextwoff2 []byte

//go:embed pages/manrope-latin.woff2
var Manropelatinwoff2 []byte

//go:embed pages/mstile-150x150.png
var Mstile150x150png []byte

//go:embed pages/site.webmanifest
var Sitewebmanifest []byte

//go:embed pages/sw.js
var Swjs []byte
