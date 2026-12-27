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

//go:embed pages/assets/About-DBGmjJGk.js
var AssetsAboutDBGmjJGkjs []byte

//go:embed pages/assets/Add-l4O8lEDo.js
var AssetsAddl4O8lEDojs []byte

//go:embed pages/assets/AddTorrentModal-Bbtw8ybC.js
var AssetsAddTorrentModalBbtw8ybCjs []byte

//go:embed pages/assets/CacheMap-XHr0WvuB.js
var AssetsCacheMapXHr0WvuBjs []byte

//go:embed pages/assets/CaptionPanel-Cjxq0gru.js
var AssetsCaptionPanelCjxq0grujs []byte

//go:embed pages/assets/CastButton-Cw39GXDX.js
var AssetsCastButtonCw39GXDXjs []byte

//go:embed pages/assets/Certificates--cjLWoTQ.js
var AssetsCertificatescjLWoTQjs []byte

//go:embed pages/assets/CommandPalette-Bjetts_i.js
var AssetsCommandPaletteBjettsijs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-Bw10WUpx.js
var AssetsFlowDiagnosticsDrawerBw10WUpxjs []byte

//go:embed pages/assets/FlowHealthPanel-Cy9ZCkR9.js
var AssetsFlowHealthPanelCy9ZCkR9js []byte

//go:embed pages/assets/FlowHistoricalChart-DWvF_Le5.js
var AssetsFlowHistoricalChartDWvFLe5js []byte

//go:embed pages/assets/GstRuntimeStatus-CCkARqej.js
var AssetsGstRuntimeStatusCCkARqejjs []byte

//go:embed pages/assets/Handoffs-D9YJ1IHs.js
var AssetsHandoffsD9YJ1IHsjs []byte

//go:embed pages/assets/IntegrationSettings-CstY3WHN.js
var AssetsIntegrationSettingsCstY3WHNjs []byte

//go:embed pages/assets/LANTest-DIg4ewHv.js
var AssetsLANTestDIg4ewHvjs []byte

//go:embed pages/assets/MaintenancePanel-CiLmvbCS.js
var AssetsMaintenancePanelCiLmvbCSjs []byte

//go:embed pages/assets/Modal-tnt22uc_.js
var AssetsModaltnt22ucjs []byte

//go:embed pages/assets/PhonePairingModal-BCTligan.js
var AssetsPhonePairingModalBCTliganjs []byte

//go:embed pages/assets/PlaybackLinks-PD6qHiO_.js
var AssetsPlaybackLinksPD6qHiOjs []byte

//go:embed pages/assets/PosterSearch-BwUAWTyk.js
var AssetsPosterSearchBwUAWTykjs []byte

//go:embed pages/assets/ProfilePlayer-CPkhtj5M.js
var AssetsProfilePlayerCPkhtj5Mjs []byte

//go:embed pages/assets/RecentSessions-DmFXWLo7.js
var AssetsRecentSessionsDmFXWLo7js []byte

//go:embed pages/assets/Series-DFLbNlDr.js
var AssetsSeriesDFLbNlDrjs []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-D-pbbM8m.js
var AssetsSessionCardDpbbM8mjs []byte

//go:embed pages/assets/Settings-Dl_WHffa.js
var AssetsSettingsDlWHffajs []byte

//go:embed pages/assets/SettingsSwitch-CcL5k2IV.js
var AssetsSettingsSwitchCcL5k2IVjs []byte

//go:embed pages/assets/Television-1bUaRvgJ.js
var AssetsTelevision1bUaRvgJjs []byte

//go:embed pages/assets/TorrentFilesDialog-CYF4MY0A.js
var AssetsTorrentFilesDialogCYF4MY0Ajs []byte

//go:embed pages/assets/Torrents-CIM2V3J0.js
var AssetsTorrentsCIM2V3J0js []byte

//go:embed pages/assets/autoCaptions-vN0C05ks.js
var AssetsautoCaptionsvN0C05ksjs []byte

//go:embed pages/assets/certificates-DdPnJfTc.js
var AssetscertificatesDdPnJfTcjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnostics-DSI9BZDy.js
var AssetsdiagnosticsDSI9BZDyjs []byte

//go:embed pages/assets/diagnosticsModule-B0qeIUsc.js
var AssetsdiagnosticsModuleB0qeIUscjs []byte

//go:embed pages/assets/external-link-ULXxP3ht.js
var AssetsexternallinkULXxP3htjs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-B8IJLcTb.js
var AssetsindexB8IJLcTbjs []byte

//go:embed pages/assets/index-BNyS3_Is.css
var AssetsindexBNyS3Iscss []byte

//go:embed pages/assets/integrations-CsJ3ck3i.js
var AssetsintegrationsCsJ3ck3ijs []byte

//go:embed pages/assets/mediaBase-SHRNgmEm.js
var AssetsmediaBaseSHRNgmEmjs []byte

//go:embed pages/assets/profile-BbcQx5W1.js
var AssetsprofileBbcQx5W1js []byte

//go:embed pages/assets/qr-BTGTWC50.js
var AssetsqrBTGTWC50js []byte

//go:embed pages/assets/resolveArtwork-D-pIOG8n.js
var AssetsresolveArtworkDpIOG8njs []byte

//go:embed pages/assets/subtitles-AXSzsxSx.js
var AssetssubtitlesAXSzsxSxjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-BrwAlSLo.js
var AssetstranslationBrwAlSLojs []byte

//go:embed pages/assets/translation-C8BECvbh.js
var AssetstranslationC8BECvbhjs []byte

//go:embed pages/assets/translation-DRGqjsHV.js
var AssetstranslationDRGqjsHVjs []byte

//go:embed pages/assets/translation-DWi9rkIV.js
var AssetstranslationDWi9rkIVjs []byte

//go:embed pages/assets/translation-DgA6QInF.js
var AssetstranslationDgA6QInFjs []byte

//go:embed pages/assets/translation-DwpeCTtQ.js
var AssetstranslationDwpeCTtQjs []byte

//go:embed pages/assets/useMutation-YxnNadRq.js
var AssetsuseMutationYxnNadRqjs []byte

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
