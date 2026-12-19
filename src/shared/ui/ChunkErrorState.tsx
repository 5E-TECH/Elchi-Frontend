// dizayn-v2: tizim-errors
import { useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "./primitives/ErrorState";

/**
 * Bo'lim fayli jim qayta urinishlardan keyin ham yuklanmadi (`shared/lib/chunkWarmup.ts`): sahifa o'rnida sabab va
 * «Qayta urinish». Aloqa qaytsa (`online`) — o'zi qayta urinadi.
 */
export const ChunkErrorState = ({ offline, onRetry }: { offline: boolean; onRetry: () => void }) => {
  const { t } = useTranslation("ui");
  const retry = useEffectEvent(onRetry);
  useEffect(() => {
    const onOnline = () => retry();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);
  return (
    <ErrorState
      size="page"
      kind="offline"
      title={offline ? undefined : t("states.chunk.title")}
      description={offline ? undefined : t("states.chunk.description")}
      onRetry={onRetry}
    />
  );
};
