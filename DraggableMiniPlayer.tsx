import { GlobalMediaPlayer } from './GlobalMediaPlayer';

export function DraggableMiniPlayer({
  onExpand,
  onMinimize,
}: {
  onExpand: (videoId: string) => void;
  onMinimize?: () => void;
}) {
  return (
    <GlobalMediaPlayer
      onExpand={onExpand}
      onMinimize={onMinimize || (() => {})}
    />
  );
}
