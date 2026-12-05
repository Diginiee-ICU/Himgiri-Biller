import { syncOfflineQueue, type QueuedOfflineAction } from "@/utils/offlineQueue";
import { documentsService } from "@/services/documentsService";
import { partiesService } from "@/services/partiesService";
import { productsService } from "@/services/productsService";

export async function flushOfflineMutations(userId?: string) {
  return syncOfflineQueue(async (action: QueuedOfflineAction) => {
    switch (action.type) {
      case "SAVE_DOCUMENT":
        await documentsService.saveDocument(action.payload as any, userId);
        break;
      case "RECORD_PAYMENT":
        await partiesService.recordTransaction(action.orgId, action.payload as any, userId);
        break;
      case "SAVE_PARTY": {
        const p = action.payload as any;
        if (p.party_type === "supplier") {
          await partiesService.createSupplier(action.orgId, p);
        } else {
          await partiesService.createCustomer(action.orgId, p);
        }
        break;
      }
      case "SAVE_PRODUCT":
        await productsService.create(action.orgId, action.payload as any);
        break;
    }
  });
}
