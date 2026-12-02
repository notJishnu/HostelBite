export type RootRoutes = {
  Account: undefined;
  Inbox: undefined;
  Main: undefined;
  Product: { listingId: string };
  Cart: undefined;
  Order: { orderId: string };
  EditListing: { listingId?: string };
  Admin: undefined;
};
