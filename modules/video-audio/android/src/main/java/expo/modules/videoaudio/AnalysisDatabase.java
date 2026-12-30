package expo.modules.videoaudio;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.room.Database;
import androidx.room.Room;
import androidx.room.RoomDatabase;
import androidx.room.migration.Migration;
import androidx.sqlite.db.SupportSQLiteDatabase;

@Database(entities = {AnalysisRecord.class, LearningDecision.class}, version = 2, exportSchema = false)
public abstract class AnalysisDatabase extends RoomDatabase {
  public abstract AnalysisDao analysisDao();

  private static final Migration MIGRATION_1_2 = new Migration(1, 2) {
    @Override
    public void migrate(@NonNull SupportSQLiteDatabase database) {
      database.execSQL("CREATE TABLE IF NOT EXISTS `learning_decision` (`ruleId` TEXT NOT NULL, `keywordsJson` TEXT NOT NULL, `targetType` TEXT NOT NULL, `targetName` TEXT NOT NULL, `createdAtMs` INTEGER NOT NULL, PRIMARY KEY(`ruleId`))");
    }
  };

  private static volatile AnalysisDatabase instance;

  public static AnalysisDatabase get(Context context) {
    if (instance == null) {
      synchronized (AnalysisDatabase.class) {
        if (instance == null) {
          instance = Room.databaseBuilder(context.getApplicationContext(), AnalysisDatabase.class,
              "video-analysis.db").addMigrations(MIGRATION_1_2).build();
        }
      }
    }
    return instance;
  }
}
