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

//go:embed pages/assets/About-Vk1Whtuu.js
var AssetsAboutVk1Whtuujs []byte

//go:embed pages/assets/Add-CVgfai3T.js
var AssetsAddCVgfai3Tjs []byte

//go:embed pages/assets/AddTorrentModal-sUe_NaJj.js
var AssetsAddTorrentModalsUeNaJjjs []byte

//go:embed pages/assets/CacheMap-BfXBWj2b.js
var AssetsCacheMapBfXBWj2bjs []byte

//go:embed pages/assets/CaptionPanel-CpqdKpdp.js
var AssetsCaptionPanelCpqdKpdpjs []byte

//go:embed pages/assets/CastButton-A_VI1dEg.js
var AssetsCastButtonAVI1dEgjs []byte

//go:embed pages/assets/Certificates-C_faFJ4S.js
var AssetsCertificatesCfaFJ4Sjs []byte

//go:embed pages/assets/CommandPalette-Bm0pZwxP.js
var AssetsCommandPaletteBm0pZwxPjs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-DcHoZlLw.js
var AssetsFlowDiagnosticsDrawerDcHoZlLwjs []byte

//go:embed pages/assets/FlowHealthPanel-CHYq27O7.js
var AssetsFlowHealthPanelCHYq27O7js []byte

//go:embed pages/assets/FlowHistoricalChart-Dri2mrqR.js
var AssetsFlowHistoricalChartDri2mrqRjs []byte

//go:embed pages/assets/GstRuntimeStatus-B4k7AOLs.js
var AssetsGstRuntimeStatusB4k7AOLsjs []byte

//go:embed pages/assets/Handoffs-DSCp5XvY.js
var AssetsHandoffsDSCp5XvYjs []byte

//go:embed pages/assets/IntegrationSettings-CEIu2NVl.js
var AssetsIntegrationSettingsCEIu2NVljs []byte

//go:embed pages/assets/LANTest-O5kuztyy.js
var AssetsLANTestO5kuztyyjs []byte

//go:embed pages/assets/MaintenancePanel-DherDIiR.js
var AssetsMaintenancePanelDherDIiRjs []byte

//go:embed pages/assets/Modal-WLoxq38V.js
var AssetsModalWLoxq38Vjs []byte

//go:embed pages/assets/PhonePairingModal-ClZeRiYQ.js
var AssetsPhonePairingModalClZeRiYQjs []byte

//go:embed pages/assets/PlaybackLinks-Bho0jgCd.js
var AssetsPlaybackLinksBho0jgCdjs []byte

//go:embed pages/assets/PosterSearch-COaljGzu.js
var AssetsPosterSearchCOaljGzujs []byte

//go:embed pages/assets/ProfilePlayer-CFNFAUbc.js
var AssetsProfilePlayerCFNFAUbcjs []byte

//go:embed pages/assets/RecentSessions-BfvNo7P8.js
var AssetsRecentSessionsBfvNo7P8js []byte

//go:embed pages/assets/Series-Bn5tbGO6.js
var AssetsSeriesBn5tbGO6js []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-B5lnO2L7.js
var AssetsSessionCardB5lnO2L7js []byte

//go:embed pages/assets/Settings-CbmfVm78.js
var AssetsSettingsCbmfVm78js []byte

//go:embed pages/assets/Television-_fE1_zg6.js
var AssetsTelevisionfE1zg6js []byte

//go:embed pages/assets/TorrentFilesDialog-CQiD_1cc.js
var AssetsTorrentFilesDialogCQiD1ccjs []byte

//go:embed pages/assets/Torrents-yKPUO_Qr.js
var AssetsTorrentsyKPUOQrjs []byte

//go:embed pages/assets/autoCaptions-Bd3w0KSc.js
var AssetsautoCaptionsBd3w0KScjs []byte

//go:embed pages/assets/certificates-D6dhv-ZZ.js
var AssetscertificatesD6dhvZZjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnostics-CZeSzhUe.js
var AssetsdiagnosticsCZeSzhUejs []byte

//go:embed pages/assets/diagnosticsModule-bomY5CK3.js
var AssetsdiagnosticsModulebomY5CK3js []byte

//go:embed pages/assets/external-link-CJHnS6hy.js
var AssetsexternallinkCJHnS6hyjs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-BwHs2LhX.js
var AssetsindexBwHs2LhXjs []byte

//go:embed pages/assets/index-Chmbt7Fy.css
var AssetsindexChmbt7Fycss []byte

//go:embed pages/assets/integrations-jtuFTYsI.js
var AssetsintegrationsjtuFTYsIjs []byte

//go:embed pages/assets/mediaBase-BaG0RmaV.js
var AssetsmediaBaseBaG0RmaVjs []byte

//go:embed pages/assets/profile-BKsZUyKY.js
var AssetsprofileBKsZUyKYjs []byte

//go:embed pages/assets/qr-DJZ8CT1E.js
var AssetsqrDJZ8CT1Ejs []byte

//go:embed pages/assets/resolveArtwork-V9q0sDfn.js
var AssetsresolveArtworkV9q0sDfnjs []byte

//go:embed pages/assets/subtitles-BgqYyBnt.js
var AssetssubtitlesBgqYyBntjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-BWOoJclX.js
var AssetstranslationBWOoJclXjs []byte

//go:embed pages/assets/translation-CH50wd7v.js
var AssetstranslationCH50wd7vjs []byte

//go:embed pages/assets/translation-CqAYmhmS.js
var AssetstranslationCqAYmhmSjs []byte

//go:embed pages/assets/translation-Csr6-oP9.js
var AssetstranslationCsr6oP9js []byte

//go:embed pages/assets/translation-DVkfGTbU.js
var AssetstranslationDVkfGTbUjs []byte

//go:embed pages/assets/translation-DqeNPpfD.js
var AssetstranslationDqeNPpfDjs []byte

//go:embed pages/assets/useMutation-D5ve2-Xu.js
var AssetsuseMutationD5ve2Xujs []byte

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
