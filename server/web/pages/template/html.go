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

//go:embed pages/assets/About-CDjVDW2o.js
var AssetsAboutCDjVDW2ojs []byte

//go:embed pages/assets/Add-DskmjBp_.js
var AssetsAddDskmjBpjs []byte

//go:embed pages/assets/AddTorrentModal-DENXADr4.js
var AssetsAddTorrentModalDENXADr4js []byte

//go:embed pages/assets/CacheMap-BXcE_PgW.js
var AssetsCacheMapBXcEPgWjs []byte

//go:embed pages/assets/CaptionPanel-BvrRhyDH.js
var AssetsCaptionPanelBvrRhyDHjs []byte

//go:embed pages/assets/CastButton-HoIKdiS6.js
var AssetsCastButtonHoIKdiS6js []byte

//go:embed pages/assets/Certificates-CYRNrHeh.js
var AssetsCertificatesCYRNrHehjs []byte

//go:embed pages/assets/CommandPalette-BwWT_K9j.js
var AssetsCommandPaletteBwWTK9jjs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-Cp1VRDEi.js
var AssetsFlowDiagnosticsDrawerCp1VRDEijs []byte

//go:embed pages/assets/FlowHealthPanel-Cd_b_Ekg.js
var AssetsFlowHealthPanelCdbEkgjs []byte

//go:embed pages/assets/FlowHistoricalChart-B28ruIJL.js
var AssetsFlowHistoricalChartB28ruIJLjs []byte

//go:embed pages/assets/GstRuntimeStatus-He9lqWK8.js
var AssetsGstRuntimeStatusHe9lqWK8js []byte

//go:embed pages/assets/Handoffs-DQ2Qj3yQ.js
var AssetsHandoffsDQ2Qj3yQjs []byte

//go:embed pages/assets/IntegrationSettings-CFlynBwg.js
var AssetsIntegrationSettingsCFlynBwgjs []byte

//go:embed pages/assets/LANTest-hUPMk8sa.js
var AssetsLANTesthUPMk8sajs []byte

//go:embed pages/assets/MaintenancePanel-DtY7mmsK.js
var AssetsMaintenancePanelDtY7mmsKjs []byte

//go:embed pages/assets/Modal-DNB04Qdl.js
var AssetsModalDNB04Qdljs []byte

//go:embed pages/assets/PhonePairingModal-BkutiK3_.js
var AssetsPhonePairingModalBkutiK3js []byte

//go:embed pages/assets/PlaybackLinks-CvMYF1lQ.js
var AssetsPlaybackLinksCvMYF1lQjs []byte

//go:embed pages/assets/PosterSearch-U-LUVFCT.js
var AssetsPosterSearchULUVFCTjs []byte

//go:embed pages/assets/ProfilePlayer-B1EQyfzi.js
var AssetsProfilePlayerB1EQyfzijs []byte

//go:embed pages/assets/RecentSessions-6x3ebUiT.js
var AssetsRecentSessions6x3ebUiTjs []byte

//go:embed pages/assets/Series-D2B0FYR7.js
var AssetsSeriesD2B0FYR7js []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-xErWfoWl.js
var AssetsSessionCardxErWfoWljs []byte

//go:embed pages/assets/Settings-v0sQhkUD.js
var AssetsSettingsv0sQhkUDjs []byte

//go:embed pages/assets/SettingsSwitch-Bs1-CWtz.js
var AssetsSettingsSwitchBs1CWtzjs []byte

//go:embed pages/assets/Television-2MpjmR4A.js
var AssetsTelevision2MpjmR4Ajs []byte

//go:embed pages/assets/TorrentFilesDialog-BDLdB-KO.js
var AssetsTorrentFilesDialogBDLdBKOjs []byte

//go:embed pages/assets/Torrents-BBYqvu0l.js
var AssetsTorrentsBBYqvu0ljs []byte

//go:embed pages/assets/autoCaptions-Dx4krfNo.js
var AssetsautoCaptionsDx4krfNojs []byte

//go:embed pages/assets/certificates-Bxi9xkt0.js
var AssetscertificatesBxi9xkt0js []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnostics-BGxNSWJl.js
var AssetsdiagnosticsBGxNSWJljs []byte

//go:embed pages/assets/diagnosticsModule-5NAYo9WA.js
var AssetsdiagnosticsModule5NAYo9WAjs []byte

//go:embed pages/assets/external-link-CyezsHMB.js
var AssetsexternallinkCyezsHMBjs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-D3OI1XAm.js
var AssetsindexD3OI1XAmjs []byte

//go:embed pages/assets/index-DfjoPjfz.css
var AssetsindexDfjoPjfzcss []byte

//go:embed pages/assets/integrations-NqKTDhjm.js
var AssetsintegrationsNqKTDhjmjs []byte

//go:embed pages/assets/mediaBase-BKuHVcIT.js
var AssetsmediaBaseBKuHVcITjs []byte

//go:embed pages/assets/profile--0YPU1f0.js
var Assetsprofile0YPU1f0js []byte

//go:embed pages/assets/qr-8BDpbL7L.js
var Assetsqr8BDpbL7Ljs []byte

//go:embed pages/assets/resolveArtwork-zGbU_-8Z.js
var AssetsresolveArtworkzGbU8Zjs []byte

//go:embed pages/assets/subtitles-C4ruBPwA.js
var AssetssubtitlesC4ruBPwAjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-AAIZJyVZ.js
var AssetstranslationAAIZJyVZjs []byte

//go:embed pages/assets/translation-ASlvzYmo.js
var AssetstranslationASlvzYmojs []byte

//go:embed pages/assets/translation-BEN-vJey.js
var AssetstranslationBENvJeyjs []byte

//go:embed pages/assets/translation-C9Jlm8ru.js
var AssetstranslationC9Jlm8rujs []byte

//go:embed pages/assets/translation-CuWxNqJj.js
var AssetstranslationCuWxNqJjjs []byte

//go:embed pages/assets/translation-lbafRWNb.js
var AssetstranslationlbafRWNbjs []byte

//go:embed pages/assets/useMutation-C_9ss69y.js
var AssetsuseMutationC9ss69yjs []byte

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
