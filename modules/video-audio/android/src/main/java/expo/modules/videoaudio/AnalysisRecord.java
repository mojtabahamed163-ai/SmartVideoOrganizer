package expo.modules.videoaudio;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "video_analysis")
public class AnalysisRecord {
  @PrimaryKey @NonNull public String videoId;
  public long fileSizeBytes;
  public long modifiedTimeMs;
  @NonNull public String modelFingerprint;
  @NonNull public String speechText;
  @NonNull public String extractedText;
  @NonNull public String category;
  public double confidence;
  @NonNull public String reason;
  public double frameSimilarity;
  public long analyzedAtMs;
  @NonNull public String batchState;

  public AnalysisRecord(@NonNull String videoId, long fileSizeBytes, long modifiedTimeMs,
      @NonNull String modelFingerprint, @NonNull String speechText, @NonNull String extractedText,
      @NonNull String category, double confidence, @NonNull String reason,
      double frameSimilarity, long analyzedAtMs, @NonNull String batchState) {
    this.videoId = videoId;
    this.fileSizeBytes = fileSizeBytes;
    this.modifiedTimeMs = modifiedTimeMs;
    this.modelFingerprint = modelFingerprint;
    this.speechText = speechText;
    this.extractedText = extractedText;
    this.category = category;
    this.confidence = confidence;
    this.reason = reason;
    this.frameSimilarity = frameSimilarity;
    this.analyzedAtMs = analyzedAtMs;
    this.batchState = batchState;
  }
}
