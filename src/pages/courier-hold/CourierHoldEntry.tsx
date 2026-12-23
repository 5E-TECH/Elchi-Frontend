import { useSelector } from "react-redux";
import { Navigate, useLocation } from "react-router-dom";
import type { RootState } from "../../app/config/store";
import CourierHoldPage from "./index";
import { legacyCourierHoldOrdersHref } from "./model/courierHoldView";

/**
 * `/courier-hold` (ega 2026-12-23): kuryer — o'z «Kuryerdagi buyurtmalar» sahifasi (o'zgarmagan; kirish — o'z
 * «Buyurtmalar» sarlavhasidagi havola). Superadmin, admin, menejer, market — Buyurtmalar ro'yxatidagi «Limitdan
 * oshganlar» rejimiga yo'naltiriladi (eski menyu havolasi, xatcho'p va ogohlantirishdagi havola ishlayveradi).
 */
const CourierHoldEntry = () => {
  const role = useSelector((state: RootState) => state.role.role);
  const location = useLocation();
  if (role === "courier") return <CourierHoldPage />;
  return <Navigate replace to={legacyCourierHoldOrdersHref(new URLSearchParams(location.search))} />;
};

export default CourierHoldEntry;
