// dizayn-v2: (maket yo'q) common-inbox
import { useCallback, useState } from "react";
import { useLocation, useMatch, useNavigate } from "react-router-dom";
import { INBOX_PATH, isFromInboxList } from "../../../entities/notification-inbox";
import { KEEP_SHELL_SCROLL } from "../../../shared/lib/shellScrollState";
import NotificationDetail from "./NotificationDetail";

/**
 * `/inbox/:id` — quti sahifasi ichida (route bolasi `element: null`, ro'yxat orqada joyida turadi). Yopish:
 * ro'yxatdan ochilgan bo'lsa — brauzer «Orqaga» (filtr, sahifa, skroll o'sha holatda), aks holda — `/inbox`
 * (`replace`: brauzer «Orqaga» si keyin kelgan joyga qaytaradi).
 */
const NotificationDetailRoute = () => {
  const match = useMatch(`${INBOX_PATH}/:id`);
  const id = match?.params.id ?? null;
  const location = useLocation();
  const navigate = useNavigate();
  // Kompyuterda oyna yopilish harakati tugaguncha oxirgi xabar ko'rinib turadi.
  const [shownId, setShownId] = useState<string | null>(id);
  if (id && id !== shownId) setShownId(id);

  const fromList = isFromInboxList(location.state);
  const { search } = location;
  const close = useCallback(() => {
    if (fromList) void navigate(-1);
    else void navigate({ pathname: INBOX_PATH, search }, { replace: true, state: KEEP_SHELL_SCROLL });
  }, [fromList, navigate, search]);

  if (!shownId) return null;
  return (
    <NotificationDetail
      id={id ?? shownId}
      open={Boolean(id)}
      onClose={close}
      onExited={() => setShownId(null)}
    />
  );
};

export default NotificationDetailRoute;
