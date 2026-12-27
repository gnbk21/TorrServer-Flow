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

//go:embed pages/assets/About-BiiZ6MXf.js
var AssetsAboutBiiZ6MXfjs []byte

//go:embed pages/assets/Add-Cp9uBR71.js
var AssetsAddCp9uBR71js []byte

//go:embed pages/assets/AddTorrentModal-B4WFYa1_.js
var AssetsAddTorrentModalB4WFYa1js []byte

//go:embed pages/assets/CacheMap-4Lyqh8xB.js
var AssetsCacheMap4Lyqh8xBjs []byte

//go:embed pages/assets/CaptionPanel-CBNmYACb.js
var AssetsCaptionPanelCBNmYACbjs []byte

//go:embed pages/assets/CastButton-DD3g-oWE.js
var AssetsCastButtonDD3goWEjs []byte

//go:embed pages/assets/Certificates-D12Shwxx.js
var AssetsCertificatesD12Shwxxjs []byte

//go:embed pages/assets/CommandPalette-CKsnPJIQ.js
var AssetsCommandPaletteCKsnPJIQjs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-dTffE45t.js
var AssetsFlowDiagnosticsDrawerdTffE45tjs []byte

//go:embed pages/assets/FlowHealthPanel-DjvsgNxX.js
var AssetsFlowHealthPanelDjvsgNxXjs []byte

//go:embed pages/assets/FlowHistoricalChart-DvfXDXx4.js
var AssetsFlowHistoricalChartDvfXDXx4js []byte

//go:embed pages/assets/GstRuntimeStatus-DXWrpb2l.js
var AssetsGstRuntimeStatusDXWrpb2ljs []byte

//go:embed pages/assets/Handoffs-CW7jPKqW.js
var AssetsHandoffsCW7jPKqWjs []byte

//go:embed pages/assets/IntegrationSettings-Ci6_xdxq.js
var AssetsIntegrationSettingsCi6xdxqjs []byte

//go:embed pages/assets/LANTest-CWw8ohX_.js
var AssetsLANTestCWw8ohXjs []byte

//go:embed pages/assets/MaintenancePanel-DwJP7BJg.js
var AssetsMaintenancePanelDwJP7BJgjs []byte

//go:embed pages/assets/Modal-BY0PA3tQ.js
var AssetsModalBY0PA3tQjs []byte

//go:embed pages/assets/PhonePairingModal-Bb62-kKO.js
var AssetsPhonePairingModalBb62kKOjs []byte

//go:embed pages/assets/PlaybackLinks-DSJcVq46.js
var AssetsPlaybackLinksDSJcVq46js []byte

//go:embed pages/assets/PosterSearch-NKIDygI8.js
var AssetsPosterSearchNKIDygI8js []byte

//go:embed pages/assets/ProfilePlayer-k00cr7WB.js
var AssetsProfilePlayerk00cr7WBjs []byte

//go:embed pages/assets/RecentSessions-BbRpuW2D.js
var AssetsRecentSessionsBbRpuW2Djs []byte

//go:embed pages/assets/Series-D9-Osa5D.js
var AssetsSeriesD9Osa5Djs []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-C12UVPLv.js
var AssetsSessionCardC12UVPLvjs []byte

//go:embed pages/assets/Settings-CnBs04_X.js
var AssetsSettingsCnBs04Xjs []byte

//go:embed pages/assets/SettingsSwitch-CGdKzqKi.js
var AssetsSettingsSwitchCGdKzqKijs []byte

//go:embed pages/assets/Television-DgaAHMl1.js
var AssetsTelevisionDgaAHMl1js []byte

//go:embed pages/assets/TorrentFilesDialog-E5AdppfO.js
var AssetsTorrentFilesDialogE5AdppfOjs []byte

//go:embed pages/assets/Torrents-J__KU-UP.js
var AssetsTorrentsJKUUPjs []byte

//go:embed pages/assets/autoCaptions-CrT6zxnq.js
var AssetsautoCaptionsCrT6zxnqjs []byte

//go:embed pages/assets/certificates-C50E7PlB.js
var AssetscertificatesC50E7PlBjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnostics-u_3Kls0s.js
var Assetsdiagnosticsu3Kls0sjs []byte

//go:embed pages/assets/diagnosticsModule-CQ88OIg-.js
var AssetsdiagnosticsModuleCQ88OIgjs []byte

//go:embed pages/assets/external-link-DgW8JlVl.js
var AssetsexternallinkDgW8JlVljs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-B_eGD2Lw.js
var AssetsindexBeGD2Lwjs []byte

//go:embed pages/assets/index-qC67_tMD.css
var AssetsindexqC67tMDcss []byte

//go:embed pages/assets/integrations-DqXDNbYb.js
var AssetsintegrationsDqXDNbYbjs []byte

//go:embed pages/assets/mediaBase-1wdLJZKy.js
var AssetsmediaBase1wdLJZKyjs []byte

//go:embed pages/assets/profile-BE8qHwD8.js
var AssetsprofileBE8qHwD8js []byte

//go:embed pages/assets/qr-DJ00jdmN.js
var AssetsqrDJ00jdmNjs []byte

//go:embed pages/assets/resolveArtwork-D7D1U09R.js
var AssetsresolveArtworkD7D1U09Rjs []byte

//go:embed pages/assets/subtitles-CkN6O9-q.js
var AssetssubtitlesCkN6O9qjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-BiERee5W.js
var AssetstranslationBiERee5Wjs []byte

//go:embed pages/assets/translation-Bk4YEhlr.js
var AssetstranslationBk4YEhlrjs []byte

//go:embed pages/assets/translation-BwgDOrqO.js
var AssetstranslationBwgDOrqOjs []byte

//go:embed pages/assets/translation-CLN5PVGn.js
var AssetstranslationCLN5PVGnjs []byte

//go:embed pages/assets/translation-D1LqYOWC.js
var AssetstranslationD1LqYOWCjs []byte

//go:embed pages/assets/translation-DUi3G2Io.js
var AssetstranslationDUi3G2Iojs []byte

//go:embed pages/assets/useMutation-9A6JIPJF.js
var AssetsuseMutation9A6JIPJFjs []byte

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
