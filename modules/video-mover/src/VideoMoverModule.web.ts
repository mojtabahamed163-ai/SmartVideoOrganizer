import { registerWebModule, NativeModule } from 'expo';

// VideoMoverModule is not available on the web platform.
class VideoMoverModule extends NativeModule<{}> {}

export default registerWebModule(VideoMoverModule, 'VideoMoverModule');
