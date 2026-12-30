import { withAndroidManifest, type ConfigPlugin } from "@expo/config-plugins";

const READ_EXTERNAL_STORAGE = "android.permission.READ_EXTERNAL_STORAGE";
const MAX_LEGACY_API = "32";

const withAndroid12VideoPermission: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const permissions = manifest["uses-permission"] ?? [];
    let permission = permissions.find((entry) => entry.$["android:name"] === READ_EXTERNAL_STORAGE);

    if (!permission) {
      permission = { $: { "android:name": READ_EXTERNAL_STORAGE } };
      permissions.push(permission);
      manifest["uses-permission"] = permissions;
    }

    const attributes = permission.$ as Record<string, string>;
    delete attributes["tools:node"];
    attributes["android:maxSdkVersion"] = MAX_LEGACY_API;
    return config;
  });

export default withAndroid12VideoPermission;
