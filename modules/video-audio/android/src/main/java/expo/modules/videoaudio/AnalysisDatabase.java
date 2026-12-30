package expo.modules.videoaudio;

import android.content.Context;
import androidx.room.Database;
import androidx.room.Room;
import androidx.room.RoomDatabase;

@Database(entities = {AnalysisRecord.class}, version = 1, exportSchema = false)
public abstract class AnalysisDatabase extends RoomDatabase {
  public abstract AnalysisDao analysisDao();

  private static volatile AnalysisDatabase instance;

  public static AnalysisDatabase get(Context context) {
    if (instance == null) {
      synchronized (AnalysisDatabase.class) {
        if (instance == null) {
          instance = Room.databaseBuilder(context.getApplicationContext(), AnalysisDatabase.class,
              "video-analysis.db").build();
        }
      }
    }
    return instance;
  }
}
