import { recognizeText } from "@infinitered/react-native-mlkit-text-recognition";

export async function recognizeVideoFrameText(frameUri: string): Promise<string> {
  const result = await recognizeText(frameUri);
  return result.text ?? "";
}
