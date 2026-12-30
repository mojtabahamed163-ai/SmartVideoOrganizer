import { withAndroidManifest, type ConfigPlugin } from "@expo/config-plugins";

const withRemoveLegacyStorage: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application?.[0];
    const attributes = application?.$ as Record<string, string> | undefined;
    if (attributes) delete attributes["android:requestLegacyExternalStorage"];
    return config;
  });

export default withRemoveLegacyStorage;
