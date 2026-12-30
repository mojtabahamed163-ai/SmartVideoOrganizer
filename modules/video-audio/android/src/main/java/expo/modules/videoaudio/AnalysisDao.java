package expo.modules.videoaudio;

import androidx.room.Dao;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;

@Dao
public interface AnalysisDao {
  @Query("SELECT * FROM video_analysis WHERE videoId = :videoId AND fileSizeBytes = :fileSizeBytes AND modifiedTimeMs = :modifiedTimeMs AND modelFingerprint = :modelFingerprint LIMIT 1")
  AnalysisRecord find(String videoId, long fileSizeBytes, long modifiedTimeMs, String modelFingerprint);

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  void save(AnalysisRecord record);

  @Query("SELECT * FROM video_analysis WHERE batchState IN ('waiting', 'ready') AND category <> '' AND confidence >= 0.6")
  java.util.List<AnalysisRecord> getBatchCandidates();

  @Query("UPDATE video_analysis SET batchState = :state WHERE videoId IN (:videoIds)")
  void updateBatchState(java.util.List<String> videoIds, String state);

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  void saveLearningDecision(LearningDecision decision);

  @Query("SELECT * FROM learning_decision ORDER BY createdAtMs DESC LIMIT 200")
  java.util.List<LearningDecision> getLearningDecisions();

  @Query("DELETE FROM video_analysis WHERE videoId = :videoId")
  void delete(String videoId);
}
