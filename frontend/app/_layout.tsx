import { useFonts } from "expo-font";
import { Slot } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { palette } from "../src/ui/shared";

export default function RootLayout() {
  const [ready, error] = useFonts({
    Fredoka: { uri: require("../assets/fonts/Fredoka-Variable.ttf"), weight: "300 700" },
    "Plus Jakarta Sans": { uri: require("../assets/fonts/PlusJakartaSans-Variable.ttf"), weight: "200 800" }
  });
  return <SafeAreaProvider>
    <View style={{ flex: 1, backgroundColor: palette.canvas }}>
      {error ? <Text accessibilityRole="alert">Bundled fonts could not load. Reload Doable.</Text> : ready && <Slot />}
    </View>
  </SafeAreaProvider>;
}
