package expo.modules.videoaudio;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "learning_decision")
public class LearningDecision {
  @PrimaryKey @NonNull public String ruleId;
  @NonNull public String keywordsJson;
  @NonNull public String targetType;
  @NonNull public String targetName;
  public long createdAtMs;

  public LearningDecision(@NonNull String ruleId, @NonNull String keywordsJson,
      @NonNull String targetType, @NonNull String targetName, long createdAtMs) {
    this.ruleId = ruleId;
    this.keywordsJson = keywordsJson;
    this.targetType = targetType;
    this.targetName = targetName;
    this.createdAtMs = createdAtMs;
  }
}
