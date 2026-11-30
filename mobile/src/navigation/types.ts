export type RootRoutes = {
  Main: undefined;
  Product: { listingId: string };
  Cart: undefined;
  Order: { orderId: string };
  EditListing: { listingId?: string };
  Admin: undefined;
};
