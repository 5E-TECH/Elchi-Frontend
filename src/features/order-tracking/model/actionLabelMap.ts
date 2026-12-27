export const actionLabelMap: Record<string, string> = {
  created: "tracking.action.created",
  status_change: "tracking.action.statusChange",
  sold: "tracking.action.sold",
  paid: "tracking.action.paid",
  cancelled: "tracking.action.cancelled",
  cancelled_sent: "tracking.action.cancelledSent",
  canceled_post_created: "tracking.action.cancelledPostCreated",
  cancelled_post_created: "tracking.action.cancelledPostCreated",
  canceled_post_received: "tracking.action.cancelledPostReceived",
  cancelled_post_received: "tracking.action.cancelledPostReceived",
  // Ega 2026-12-20: bekor pochtada qabul qilinmadi — buyurtma jo'natuvchining bekorlariga qaytdi.
  cancelled_post_unreceived: "tracking.action.cancelledPostUnreceived",
  cancelled_hq_scan_received: "tracking.action.cancelledHqScanReceived",
  // BE #1106: superadmin «Bekor» ga qaytarishda posilkani «Bosh ofisda» deb belgiladi (Tezkor qabul natijasi bilan bir xil).
  rollback_parcel_marked_hq: "tracking.action.rollbackParcelMarkedHq",
  closed: "tracking.action.closed",
  received: "tracking.action.received",
  // vbu7Wr3o: filial menejeri / kuryer pochtani qabul qildi — «Qabul qilindi».
  post_received: "tracking.action.received",
  rollback: "tracking.action.rollback",
  sent: "tracking.action.sent",
  waiting: "tracking.action.waiting",
  returned_to_market: "tracking.action.returnedToMarket",
  cancelled_market_handover_manual: "tracking.action.returnedToMarket",
  // 2026-12-08: superadmin market QR/PIN'isiz, sabab bilan topshirdi.
  cancelled_market_handover_admin: "tracking.action.returnedToMarket",
  // 6kHnNH9j: ombor buyurtmasi bekor — posilka ombor filialida qabul qilinib, mahsulot o'sha omborga qaytdi.
  warehouse_returned: "tracking.action.warehouseReturned",
  // Jo'natilgan, hali qabul qilinmagan pochta boshqa filialga o'tkazildi (holat o'zgarmaydi — yo'lda).
  post_branch_reassigned: "tracking.action.postBranchReassigned",
  // ZQ5cb1KC: Bosh ofis jo'natishi — skanerlanmagan buyurtma sabab bilan qoldirildi / superadmin skansiz tanladi /
  // QR o'qilmay EL qo'lda kiritildi (holat o'zgarmaydi).
  post_left_behind: "tracking.action.postLeftBehind",
  post_unscanned_selected: "tracking.action.postUnscannedSelected",
  post_manual_entry: "tracking.action.postManualEntry",
  post_hq_unscanned_received: "tracking.action.postHqUnscannedReceived",
  // HQ rad etilgan pochtadagi bekor buyurtmani jo'natgan filialga qaytardi (holat o'zgarmaydi — `cancelled (sent)`).
  cancelled_post_returned: "tracking.action.cancelledPostReturned",
  canceled_post_returned: "tracking.action.cancelledPostReturned",
  // Kuryer jo'natilgan pochtadagi buyurtma kelmaganini bildirdi — qaytarish so'rovi (holat o'zgarmaydi — yo'lda).
  courier_return_requested: "tracking.action.courierReturnRequested",
  // Filial menejeri o'z filialiga jo'natilgan o'tkazma pochtasidagi buyurtma kelmaganini bildirdi — qaytarish so'rovi
  // (holat o'zgarmaydi — yo'lda; ega qarori 2026-11-04).
  branch_return_requested: "tracking.action.branchReturnRequested",
  // 2026-12-04: kuryer pochtasida topilmagan buyurtma kuryerda «Kutilmoqda» turgan so'rovning natijasi (holat
  // o'zgarmaydi — `waiting`): kuryer topib skanerladi / admin tasdiqladi (kuryerdan omborga) / rad etdi (kuryerda).
  courier_return_withdrawn: "tracking.action.courierReturnWithdrawn",
  return_request_approved: "tracking.action.returnRequestApproved",
  return_request_rejected: "tracking.action.returnRequestRejected",
  // 2026-11-16: operatori yo'q buyurtmaga keyin operator biriktirildi (`PUT /orders/:id/operator`, holat o'zgarmaydi).
  operator_assigned: "tracking.action.operatorAssigned",
  // COURIER-SCAN (ega, 2026-11-17): kuryer skani = qabul — kuryer buyurtmani skan bilan oldi (holat → kutilmoqda).
  courier_scan_received: "tracking.action.courierScanReceived",
  // COURIER-SCAN: o'tkazma pochtasidagi buyurtma kuryer skani bilan filialga qabul qilindi (menejersiz).
  branch_post_received_by_courier_scan: "tracking.action.branchPostReceivedByCourierScan",
  // Ega 2026-12-07: qisman sotuv va faqat faoliyat jurnalida bor amallar (backend `event_type: "audit"`).
  partly_sold: "tracking.action.partlySold",
  updated: "tracking.action.updated",
  deleted: "tracking.action.deleted",
  unassign: "tracking.action.unassign",
  "order.sell": "tracking.action.sold",
  "order.partly_sell": "tracking.action.partlySold",
  "order.cancel": "tracking.action.cancelled",
  "order.rollback": "tracking.action.rollback",
  "order.operator_assigned": "tracking.action.operatorAssigned",
  "order.extra_cost_approved": "tracking.action.extraCostApproved",
  "order.extra_cost_auto_approved": "tracking.action.extraCostApproved",
  "order.initiate_return": "tracking.action.returnRequested",
};
