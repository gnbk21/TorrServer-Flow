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

//go:embed pages/assets/About-BJzq_Yx5.js
var AssetsAboutBJzqYx5js []byte

//go:embed pages/assets/Add-DIwHJ_Bm.js
var AssetsAddDIwHJBmjs []byte

//go:embed pages/assets/AddTorrentModal-rErBntpR.js
var AssetsAddTorrentModalrErBntpRjs []byte

//go:embed pages/assets/CacheMap-BVEUaDCM.js
var AssetsCacheMapBVEUaDCMjs []byte

//go:embed pages/assets/CaptionPanel-MuX0Ycv2.js
var AssetsCaptionPanelMuX0Ycv2js []byte

//go:embed pages/assets/CastButton-DnWlk7y2.js
var AssetsCastButtonDnWlk7y2js []byte

//go:embed pages/assets/Certificates-BX59Zyo3.js
var AssetsCertificatesBX59Zyo3js []byte

//go:embed pages/assets/CommandPalette-CGHkg6wC.js
var AssetsCommandPaletteCGHkg6wCjs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-Cw5FY0Kg.js
var AssetsFlowDiagnosticsDrawerCw5FY0Kgjs []byte

//go:embed pages/assets/FlowHealthPanel-D6d9UHVX.js
var AssetsFlowHealthPanelD6d9UHVXjs []byte

//go:embed pages/assets/FlowHistoricalChart-B4YRyQqu.js
var AssetsFlowHistoricalChartB4YRyQqujs []byte

//go:embed pages/assets/GstRuntimeStatus-_zCQIfVU.js
var AssetsGstRuntimeStatuszCQIfVUjs []byte

//go:embed pages/assets/Handoffs-Bz4t_Khe.js
var AssetsHandoffsBz4tKhejs []byte

//go:embed pages/assets/IntegrationSettings-f5jjGjua.js
var AssetsIntegrationSettingsf5jjGjuajs []byte

//go:embed pages/assets/LANTest-BPSX-1q0.js
var AssetsLANTestBPSX1q0js []byte

//go:embed pages/assets/MaintenancePanel-B1UnasER.js
var AssetsMaintenancePanelB1UnasERjs []byte

//go:embed pages/assets/Modal-D-VN1OTj.js
var AssetsModalDVN1OTjjs []byte

//go:embed pages/assets/PhonePairingModal-B-xGKvIq.js
var AssetsPhonePairingModalBxGKvIqjs []byte

//go:embed pages/assets/PlaybackLinks-q4hTNq_t.js
var AssetsPlaybackLinksq4hTNqtjs []byte

//go:embed pages/assets/PosterSearch-BrrYxH10.js
var AssetsPosterSearchBrrYxH10js []byte

//go:embed pages/assets/ProfilePlayer-CFa721fz.js
var AssetsProfilePlayerCFa721fzjs []byte

//go:embed pages/assets/RecentSessions-CGM_8skq.js
var AssetsRecentSessionsCGM8skqjs []byte

//go:embed pages/assets/Series-tF8UI8qZ.js
var AssetsSeriestF8UI8qZjs []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-M_Jrjdz0.js
var AssetsSessionCardMJrjdz0js []byte

//go:embed pages/assets/Settings-DrioJs0A.js
var AssetsSettingsDrioJs0Ajs []byte

//go:embed pages/assets/Television-D6XyHfIx.js
var AssetsTelevisionD6XyHfIxjs []byte

//go:embed pages/assets/TorrentFilesDialog-DcR3rLCI.js
var AssetsTorrentFilesDialogDcR3rLCIjs []byte

//go:embed pages/assets/Torrents-Bc98wh8U.js
var AssetsTorrentsBc98wh8Ujs []byte

//go:embed pages/assets/certificates-BqzCLpkS.js
var AssetscertificatesBqzCLpkSjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnosticsModule-ZH_ZSw0P.js
var AssetsdiagnosticsModuleZHZSw0Pjs []byte

//go:embed pages/assets/episodes-BHIm7Cxi.js
var AssetsepisodesBHIm7Cxijs []byte

//go:embed pages/assets/external-link-CTjovXds.js
var AssetsexternallinkCTjovXdsjs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-BtzW1nZq.js
var AssetsindexBtzW1nZqjs []byte

//go:embed pages/assets/index-CDEDwsjw.css
var AssetsindexCDEDwsjwcss []byte

//go:embed pages/assets/integrations-BdnHgiDf.js
var AssetsintegrationsBdnHgiDfjs []byte

//go:embed pages/assets/mediaBase-4A1KMFjV.js
var AssetsmediaBase4A1KMFjVjs []byte

//go:embed pages/assets/profile-DbUlxx-N.js
var AssetsprofileDbUlxxNjs []byte

//go:embed pages/assets/qr-Bu13kRSN.js
var AssetsqrBu13kRSNjs []byte

//go:embed pages/assets/subtitles-CbQWr2oJ.js
var AssetssubtitlesCbQWr2oJjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/torrentLink-2UV4kTQo.js
var AssetstorrentLink2UV4kTQojs []byte

//go:embed pages/assets/translation-BSKXeG2Z.js
var AssetstranslationBSKXeG2Zjs []byte

//go:embed pages/assets/translation-BqN-6SXy.js
var AssetstranslationBqN6SXyjs []byte

//go:embed pages/assets/translation-C3v7HZN_.js
var AssetstranslationC3v7HZNjs []byte

//go:embed pages/assets/translation-CXY0oJya.js
var AssetstranslationCXY0oJyajs []byte

//go:embed pages/assets/translation-DM2WmZrz.js
var AssetstranslationDM2WmZrzjs []byte

//go:embed pages/assets/translation-DiSfE0BS.js
var AssetstranslationDiSfE0BSjs []byte

//go:embed pages/assets/useMutation-D9PWz6jK.js
var AssetsuseMutationD9PWz6jKjs []byte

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
