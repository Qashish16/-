module.exports = Object.freeze({
  'game-dvr-off': [
    { path: 'HKCU:\\System\\GameConfigStore', name: 'GameDVR_Enabled', type: 'DWord' },
    { path: 'HKCU:\\System\\GameConfigStore', name: 'GameDVR_FSEBehaviorMode', type: 'DWord' },
    { path: 'HKCU:\\System\\GameConfigStore', name: 'GameDVR_HonorUserFSEBehaviorMode', type: 'DWord' },
    { path: 'HKCU:\\System\\GameConfigStore', name: 'GameDVR_EFSEFeatureFlags', type: 'DWord' },
  ],
  'directx-global-high': [
    { path: 'HKCU:\\Software\\Microsoft\\DirectX\\UserGpuPreferences', name: 'DirectXUserGlobalSettings', type: 'String' },
  ],
  'game-mode-on': [
    { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'AllowAutoGameMode', type: 'DWord' },
    { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'AutoGameModeEnabled', type: 'DWord' },
  ],
  'gamebar-ui-off': [
    { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'UseNexusForGameBarEnabled', type: 'DWord' },
    { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'ShowGameBar', type: 'DWord' },
  ],
  'mouse-accel-off': [
    { path: 'HKCU:\\Control Panel\\Mouse', name: 'MouseSpeed', type: 'String' },
    { path: 'HKCU:\\Control Panel\\Mouse', name: 'MouseThreshold1', type: 'String' },
    { path: 'HKCU:\\Control Panel\\Mouse', name: 'MouseThreshold2', type: 'String' },
  ],
  'startup-delay-0': [
    { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Serialize', name: 'StartupDelayInMSec', type: 'DWord' },
  ],
  'visual-effects-performance': [
    { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects', name: 'VisualFXSetting', type: 'DWord' },
    { path: 'HKCU:\\Control Panel\\Desktop', name: 'MenuShowDelay', type: 'String' },
  ],
  'transparency-off': [
    { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'EnableTransparency', type: 'DWord' },
  ],
  'input-latency-reg': [
    { path: 'HKCU:\\Control Panel\\Keyboard', name: 'KeyboardDelay', type: 'String' },
    { path: 'HKCU:\\Control Panel\\Keyboard', name: 'KeyboardSpeed', type: 'String' },
  ],
});
