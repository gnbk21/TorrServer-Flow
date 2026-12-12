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

//go:embed pages/assets/Add-BJn-Sk6Z.js
var AssetsAddBJnSk6Zjs []byte

//go:embed pages/assets/AddTorrentModal-6YDMuYFG.js
var AssetsAddTorrentModal6YDMuYFGjs []byte

//go:embed pages/assets/Button-dhsPC-Kp.js
var AssetsButtondhsPCKpjs []byte

//go:embed pages/assets/CacheMap-CUiLycVP.js
var AssetsCacheMapCUiLycVPjs []byte

//go:embed pages/assets/CaptionPanel-Cqf35r8q.js
var AssetsCaptionPanelCqf35r8qjs []byte

//go:embed pages/assets/CastButton-Cgri-nCT.js
var AssetsCastButtonCgrinCTjs []byte

//go:embed pages/assets/Certificates-BSYLVnGz.js
var AssetsCertificatesBSYLVnGzjs []byte

//go:embed pages/assets/CommandPalette-X6KEAY7e.js
var AssetsCommandPaletteX6KEAY7ejs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-0kwj_Bxy.js
var AssetsFlowDiagnosticsDrawer0kwjBxyjs []byte

//go:embed pages/assets/FlowHealthPanel-Doqro0r9.js
var AssetsFlowHealthPanelDoqro0r9js []byte

//go:embed pages/assets/FlowHistoricalChart-B8JyvJi7.js
var AssetsFlowHistoricalChartB8JyvJi7js []byte

//go:embed pages/assets/GstRuntimeStatus-BNkgPvYX.js
var AssetsGstRuntimeStatusBNkgPvYXjs []byte

//go:embed pages/assets/Handoffs-DYc3yxeB.js
var AssetsHandoffsDYc3yxeBjs []byte

//go:embed pages/assets/IntegrationSettings-CJ73THmq.js
var AssetsIntegrationSettingsCJ73THmqjs []byte

//go:embed pages/assets/LANTest-Dwgq_phE.js
var AssetsLANTestDwgqphEjs []byte

//go:embed pages/assets/MaintenancePanel-DE5MpZo4.js
var AssetsMaintenancePanelDE5MpZo4js []byte

//go:embed pages/assets/Modal-D_qlHNO7.js
var AssetsModalDqlHNO7js []byte

//go:embed pages/assets/PhonePairingModal-D_pM6WjQ.js
var AssetsPhonePairingModalDpM6WjQjs []byte

//go:embed pages/assets/PlaybackLinks-BYj0XI7C.js
var AssetsPlaybackLinksBYj0XI7Cjs []byte

//go:embed pages/assets/PosterSearch-CDbz0vqC.js
var AssetsPosterSearchCDbz0vqCjs []byte

//go:embed pages/assets/ProfilePlayer-D5mCCHDN.js
var AssetsProfilePlayerD5mCCHDNjs []byte

//go:embed pages/assets/RecentSessions-Br2wgIyk.js
var AssetsRecentSessionsBr2wgIykjs []byte

//go:embed pages/assets/Series-BI_6-OEp.css
var AssetsSeriesBI6OEpcss []byte

//go:embed pages/assets/Series-BkdCALCT.js
var AssetsSeriesBkdCALCTjs []byte

//go:embed pages/assets/SessionCard-Bgipg4uy.js
var AssetsSessionCardBgipg4uyjs []byte

//go:embed pages/assets/Settings-DPODGJ3J.js
var AssetsSettingsDPODGJ3Jjs []byte

//go:embed pages/assets/Television-DaIpjeWZ.js
var AssetsTelevisionDaIpjeWZjs []byte

//go:embed pages/assets/TorrentFilesDialog-DcFkI_-b.js
var AssetsTorrentFilesDialogDcFkIbjs []byte

//go:embed pages/assets/Torrents-DPF7FLUd.js
var AssetsTorrentsDPF7FLUdjs []byte

//go:embed pages/assets/certificates-MCXzbzfz.js
var AssetscertificatesMCXzbzfzjs []byte

//go:embed pages/assets/client-fh9E3pgc.js
var Assetsclientfh9E3pgcjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/createLucideIcon-DiXQlPBS.js
var AssetscreateLucideIconDiXQlPBSjs []byte

//go:embed pages/assets/diagnosticsModule-B_ppY7mN.js
var AssetsdiagnosticsModuleBppY7mNjs []byte

//go:embed pages/assets/episodes-yjT1SCb5.js
var AssetsepisodesyjT1SCb5js []byte

//go:embed pages/assets/flow-BIWttQ_u.js
var AssetsflowBIWttQujs []byte

//go:embed pages/assets/hls-D2SbReJ5.js
var AssetshlsD2SbReJ5js []byte

//go:embed pages/assets/index-BamM_ee1.js
var AssetsindexBamMee1js []byte

//go:embed pages/assets/index-oZEYXeTI.css
var AssetsindexoZEYXeTIcss []byte

//go:embed pages/assets/integrations-DSjyDnO8.js
var AssetsintegrationsDSjyDnO8js []byte

//go:embed pages/assets/mediaBase-MlviG-ah.js
var AssetsmediaBaseMlviGahjs []byte

//go:embed pages/assets/networkSchema-DaS68R29.js
var AssetsnetworkSchemaDaS68R29js []byte

//go:embed pages/assets/qr-CZPQamKh.js
var AssetsqrCZPQamKhjs []byte

//go:embed pages/assets/queries-D1FSVsvn.js
var AssetsqueriesD1FSVsvnjs []byte

//go:embed pages/assets/rolldown-runtime-XKyaHtl9.js
var AssetsrolldownruntimeXKyaHtl9js []byte

//go:embed pages/assets/schemas-BZTWA_IM.js
var AssetsschemasBZTWAIMjs []byte

//go:embed pages/assets/schemas-Ct8qkdL4.js
var AssetsschemasCt8qkdL4js []byte

//go:embed pages/assets/subtitles-CYb5HoME.js
var AssetssubtitlesCYb5HoMEjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-Bt3TCAB7.js
var AssetstranslationBt3TCAB7js []byte

//go:embed pages/assets/translation-CDPgnOES.js
var AssetstranslationCDPgnOESjs []byte

//go:embed pages/assets/translation-D7P7P_ug.js
var AssetstranslationD7P7Pugjs []byte

//go:embed pages/assets/translation-DhQR6be5.js
var AssetstranslationDhQR6be5js []byte

//go:embed pages/assets/translation-O7FZHEMx.js
var AssetstranslationO7FZHEMxjs []byte

//go:embed pages/assets/translation-S1RlLdgm.js
var AssetstranslationS1RlLdgmjs []byte

//go:embed pages/assets/useMutation-DiXZZ7ca.js
var AssetsuseMutationDiXZZ7cajs []byte

//go:embed pages/assets/useQuery-BV388AOS.js
var AssetsuseQueryBV388AOSjs []byte

//go:embed pages/assets/useTranslation-CAyvEUDb.js
var AssetsuseTranslationCAyvEUDbjs []byte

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
