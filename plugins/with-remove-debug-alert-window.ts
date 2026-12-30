import { withDangerousMod, type ConfigPlugin } from "@expo/config-plugins";
import * as fs from "node:fs/promises";
import * as path from "node:path";

const withRemoveDebugAlertWindow: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    "android",
    async (config) => {
      const debugDirectory = path.join(config.modRequest.platformProjectRoot, "app", "src", "debug");
      await fs.mkdir(debugDirectory, { recursive: true });
      const manifest = [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">',
        '  <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" tools:node="remove" />',
        '  <uses-permission android:name="android.permission.ACCESS_LOCAL_NETWORK" tools:node="remove" />',
        "</manifest>",
        "",
      ].join("\n");
      await fs.writeFile(path.join(debugDirectory, "AndroidManifest.xml"), manifest, "utf8");
      return config;
    },
  ]);

export default withRemoveDebugAlertWindow;
