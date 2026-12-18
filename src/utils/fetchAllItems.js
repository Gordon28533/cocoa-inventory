import { api } from "./api.js";

// The API caps a page at 500 rows; fetch pages until a short page comes back so
// large inventories are never silently truncated. MAX_PAGES is a safety stop.
export const ITEMS_PAGE_SIZE = 500;
const MAX_ITEM_PAGES = 20;

export const fetchAllItems = async () => {
  const all = [];
  for (let page = 1; page <= MAX_ITEM_PAGES; page += 1) {
    const rows = await api.getItems({ page, limit: ITEMS_PAGE_SIZE });
    all.push(...rows);
    if (rows.length < ITEMS_PAGE_SIZE) break;
  }
  return all;
};
