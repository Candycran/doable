const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// Resolve the same validated contracts used by the offline services and test harness.
config.watchFolders.push(path.resolve(__dirname, "../shared/contracts"));
module.exports = config;
