export type Category = 'Snacks' | 'Drinks' | 'Instant food' | 'Sweet treats';
export type Payment = 'Cash' | 'UPI' | 'Cash & UPI';
export type Status = 'pending' | 'accepted' | 'completed' | 'cancelled' | 'expired';
export interface Hostel {
  id: string;
  name: string;
  active: boolean;
  staged?: boolean;
  code?: string | null;
}
export interface Person {
  id: string;
  name: string;
  hostelId: string;
  room: string;
  open: boolean;
  suspended: boolean;
  admin: boolean;
  payment: Payment;
  phone: string;
  sharePhone: boolean;
}
export interface Listing {
  photoPath?: string;
  id: string;
  sellerId: string;
  hostelId: string;
  name: string;
  description: string;
  category: Category;
  price: number;
  stock: number;
  photo: string;
  published: boolean;
}
export interface Line {
  listingId: string;
  name: string;
  price: number;
  quantity: number;
}
export interface Order {
  id: string;
  buyerId: string;
  sellerId: string;
  hostelId: string;
  room: string;
  payment: Payment;
  lines: Line[];
  status: Status;
  createdAt: number;
  acceptedAt?: number;
  deadline: number;
  reason?: string;
}
export interface Review {
  createdAt?: number;
  updatedAt?: number;
  reply?: string;
  repliedAt?: number;
  orderId: string;
  buyerId: string;
  sellerId: string;
  stars: number;
  text: string;
}
export interface Message {
  read?: boolean;
  id: string;
  orderId: string;
  senderId: string;
  text: string;
  createdAt: number;
}
export interface Report {
  reviewOrderId?: string;
  category?: string;
  status?: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolution?: string;
  createdAt?: number;
  events?: { status: string; note: string; createdAt: number }[];
  id: string;
  reporterId: string;
  listingId?: string;
  reason: string;
  resolved: boolean;
}
export interface Marketplace {
  reviewedOrderIds?: string[];
  favorites?: { userId: string; listingId: string }[];
  pageCursors?: { listings: PageCursor | null; orders: PageCursor | null };
  serverNow?: number;
  preferences?: { orderAlerts: boolean; chatAlerts: boolean; listingAlerts: boolean };
  notifications?: {
    id: string;
    title: string;
    body: string;
    data: { orderId?: string; listingId?: string };
    read: boolean;
    createdAt: number;
  }[];
  version: 1;
  currentUserId: string;
  onboarded: boolean;
  hostels: Hostel[];
  people: Person[];
  listings: Listing[];
  orders: Order[];
  reviews: Review[];
  messages: Message[];
  reports: Report[];
  follows: string[];
}
export type PageCursor = { time: string; id: string; value?: string };
export const REQUEST_MS = 15 * 60_000;
export const PICKUP_MS = 30 * 60_000;
export const categories: Category[] = ['Snacks', 'Drinks', 'Instant food', 'Sweet treats'];
export const payments: Payment[] = ['Cash', 'UPI', 'Cash & UPI'];
const clone = (state: Marketplace): Marketplace => JSON.parse(JSON.stringify(state));
export const activeOrder = (order: Order) =>
  order.status === 'pending' || order.status === 'accepted';
export const total = (order: Pick<Order, 'lines'>) =>
  order.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
export const money = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
export const person = (state: Marketplace, id: string) => {
  const found = state.people.find((p) => p.id === id);
  requireThat(found, 'This account could not be found.');
  return found;
};
function release(state: Marketplace, order: Order) {
  for (const line of order.lines) {
    const item = state.listings.find((l) => l.id === line.listingId);
    if (item) item.stock += line.quantity;
  }
}
export function expireOrders(input: Marketplace, now: number): Marketplace {
  if (!input.orders.some((o) => activeOrder(o) && o.deadline <= now)) return input;
  const state = clone(input);
  for (const order of state.orders) {
    if (!activeOrder(order) || order.deadline > now) continue;
    if (order.status === 'accepted') release(state, order);
    order.reason =
      order.status === 'pending'
        ? 'Seller did not respond within 15 minutes.'
        : 'The 30-minute pickup window ended.';
    order.status = order.status === 'pending' ? 'expired' : 'cancelled';
  }
  return state;
}
export type Command =
  | { type: 'favorite'; listingId: string; saved: boolean }
  | { type: 'editReview'; orderId: string; stars: number; text: string }
  | { type: 'reviewReply'; orderId: string; text: string }
  | { type: 'readChat'; orderId: string; messageId: string }
  | {
      type: 'triageReport';
      reportId: string;
      status: 'reviewing' | 'resolved' | 'dismissed';
      resolution: string;
      note: string;
    }
  | { type: 'preferences'; orderAlerts: boolean; chatAlerts: boolean; listingAlerts: boolean }
  | { type: 'device'; token: string; remove?: boolean }
  | { type: 'readNotifications' }
  | { type: 'moderateListing'; listingId: string; hidden: boolean }
  | { type: 'moderateReview'; orderId: string }
  | { type: 'adminInvite'; email: string }
  | { type: 'request'; id: string; items: { listingId: string; quantity: number }[] }
  | { type: 'accept' | 'complete'; orderId: string }
  | { type: 'cancel'; orderId: string; reason: string }
  | { type: 'availability'; open: boolean }
  | { type: 'listing'; listing: Listing }
  | { type: 'stock'; listingId: string; stock: number }
  | {
      type: 'profile';
      name: string;
      room: string;
      hostelId: string;
      payment: Payment;
      phone: string;
      sharePhone: boolean;
    }
  | { type: 'follow'; sellerId: string }
  | { type: 'review'; orderId: string; stars: number; text: string }
  | { type: 'message'; id: string; orderId: string; text: string }
  | {
      type: 'report';
      id: string;
      listingId?: string;
      reviewOrderId?: string;
      reason: string;
      category?: string;
    }
  | { type: 'suspend'; sellerId: string; suspended: boolean }
  | { type: 'hostel'; id: string; name: string }
  | { type: 'hostelCreate' | 'hostelEdit'; id: string; name: string; code: string }
  | { type: 'hostelStatus'; id: string; active: boolean }
  | { type: 'resolve'; reportId: string };

/** Single-device reference implementation. Production must execute these invariants on the server. */
export function transact(
  input: Marketplace,
  actorId: string,
  command: Command,
  now: number,
): Marketplace {
  const state = clone(expireOrders(input, now));
  const actor = person(state, actorId);
  if (
    command.type === 'request' ||
    command.type === 'listing' ||
    (command.type === 'availability' && command.open) ||
    (command.type === 'favorite' && command.saved)
  ) {
    requireThat(
      state.hostels.some((h) => h.id === actor.hostelId && h.active),
      'New marketplace activity is paused for your hostel.',
    );
  }
  switch (command.type) {
    case 'favorite': {
      const item = state.listings.find((l) => l.id === command.listingId);
      requireThat(
        !command.saved ||
          (item && item.hostelId === actor.hostelId && item.sellerId !== actorId && item.published),
        'Save available food from another seller in your hostel.',
      );
      state.favorites = (state.favorites ?? []).filter(
        (f) => f.userId !== actorId || f.listingId !== command.listingId,
      );
      if (command.saved) state.favorites.push({ userId: actorId, listingId: command.listingId });
      break;
    }
    case 'editReview': {
      const r = state.reviews.find((r) => r.orderId === command.orderId && r.buyerId === actorId);
      requireThat(r, 'Only the buyer can edit this review.');
      requireThat(
        Number.isInteger(command.stars) &&
          command.stars >= 1 &&
          command.stars <= 5 &&
          command.text.length <= 500,
        'Choose 1 to 5 stars and keep the review under 500 characters.',
      );
      Object.assign(r, { stars: command.stars, text: command.text.trim(), updatedAt: now });
      break;
    }
    case 'reviewReply': {
      const r = state.reviews.find((r) => r.orderId === command.orderId && r.sellerId === actorId);
      requireThat(r && !actor.suspended, 'Only the seller can reply to this review.');
      requireThat(
        command.text.trim().length > 0 && command.text.length <= 500,
        'Write a reply of 1 to 500 characters.',
      );
      Object.assign(r, { reply: command.text.trim(), repliedAt: now });
      break;
    }
    case 'readChat': {
      const o = state.orders.find((o) => o.id === command.orderId);
      requireThat(
        o && (o.buyerId === actorId || o.sellerId === actorId),
        'This chat belongs to the order participants.',
      );
      const target = state.messages.findIndex(
        (m) =>
          m.id === command.messageId && m.orderId === command.orderId && m.senderId !== actorId,
      );
      requireThat(target >= 0, 'Choose a received message in this conversation.');
      state.messages
        .slice(0, target + 1)
        .filter((m) => m.orderId === command.orderId && m.senderId !== actorId)
        .forEach((m) => {
          m.read = true;
        });
      break;
    }
    case 'triageReport': {
      requireThat(actor.admin, 'Administrator access is required.');
      const r = state.reports.find((r) => r.id === command.reportId);
      requireThat(r, 'Report not found.');
      requireThat(
        ['reviewing', 'resolved', 'dismissed'].includes(command.status),
        'Choose a moderation status.',
      );
      requireThat(
        command.resolution.length <= 500 &&
          command.note.length <= 1000 &&
          (command.status === 'reviewing' || command.resolution.trim().length >= 3),
        'Explain the decision to the reporter.',
      );
      Object.assign(r, {
        status: command.status,
        resolved: command.status !== 'reviewing',
        resolution: command.resolution.trim(),
      });
      r.events = [
        ...(r.events ?? []),
        { status: command.status, note: command.note, createdAt: now },
      ];
      break;
    }
    case 'preferences':
      state.preferences = {
        orderAlerts: command.orderAlerts,
        chatAlerts: command.chatAlerts,
        listingAlerts: command.listingAlerts,
      };
      break;
    case 'readNotifications':
      state.notifications?.forEach((n) => {
        n.read = true;
      });
      break;
    case 'device':
    case 'moderateListing':
    case 'moderateReview':
    case 'adminInvite':
      throw new Error('This operation requires the live service.');
    case 'request': {
      requireThat(
        !state.orders.some((o) => o.id === command.id),
        'This order was already submitted.',
      );
      requireThat(command.items.length > 0, 'Add an item before requesting an order.');
      requireThat(
        new Set(command.items.map((i) => i.listingId)).size === command.items.length,
        'Duplicate items are not allowed.',
      );
      const products = command.items.map((i) => state.listings.find((l) => l.id === i.listingId));
      requireThat(products.every(Boolean), 'An item is no longer available.');
      const seller = person(state, products[0]!.sellerId);
      requireThat(seller.id !== actorId, 'You cannot buy your own items.');
      requireThat(seller.hostelId === actor.hostelId, 'You can only buy within your hostel.');
      requireThat(seller.open && !seller.suspended, 'This seller is not accepting orders.');
      const lines = command.items.map((item, index) => {
        const listing = products[index]!;
        requireThat(
          listing.sellerId === seller.id,
          'Each order must contain items from one seller.',
        );
        requireThat(
          listing.published && listing.hostelId === actor.hostelId,
          'An item is no longer listed in your hostel.',
        );
        requireThat(
          Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= listing.stock,
          `${listing.name} does not have that quantity available.`,
        );
        return {
          listingId: listing.id,
          name: listing.name,
          price: listing.price,
          quantity: item.quantity,
        };
      });
      state.orders.unshift({
        id: command.id,
        buyerId: actorId,
        sellerId: seller.id,
        hostelId: actor.hostelId,
        room: seller.room,
        payment: seller.payment,
        lines,
        status: 'pending',
        createdAt: now,
        deadline: now + REQUEST_MS,
      });
      break;
    }
    case 'accept':
    case 'complete':
    case 'cancel': {
      const order = state.orders.find((o) => o.id === command.orderId);
      requireThat(order, 'Order not found.');
      requireThat(activeOrder(order), 'This order is no longer active. Refresh your orders.');
      if (command.type === 'cancel') {
        requireThat(
          order.buyerId === actorId || order.sellerId === actorId || actor.admin,
          'You cannot cancel this order.',
        );
        requireThat(command.reason.trim().length >= 3, 'Please give a reason for cancelling.');
        if (order.status === 'accepted') release(state, order);
        order.status = 'cancelled';
        order.reason = command.reason.trim().slice(0, 300);
      } else {
        requireThat(order.sellerId === actorId, 'Only the seller can update this order.');
        if (command.type === 'accept') {
          requireThat(order.status === 'pending', 'Only pending requests can be accepted.');
          requireThat(!actor.suspended, 'Your selling privileges are suspended.');
          for (const line of order.lines) {
            const listing = state.listings.find((l) => l.id === line.listingId);
            requireThat(
              listing && listing.published && listing.stock >= line.quantity,
              `${line.name} is unavailable. Decline this request so the buyer can reorder.`,
            );
          }
          for (const line of order.lines)
            state.listings.find((l) => l.id === line.listingId)!.stock -= line.quantity;
          order.status = 'accepted';
          order.acceptedAt = now;
          order.deadline = now + PICKUP_MS;
        } else {
          requireThat(order.status === 'accepted', 'Accept the order before completing pickup.');
          order.status = 'completed';
        }
      }
      break;
    }
    case 'availability':
      requireThat(!actor.suspended || !command.open, 'Your selling privileges are suspended.');
      actor.open = command.open;
      break;
    case 'listing': {
      const listing = command.listing;
      requireThat(!actor.suspended, 'Your selling privileges are suspended.');
      requireThat(
        listing.sellerId === actorId && listing.hostelId === actor.hostelId,
        'You can only list food in your own hostel.',
      );
      const existing = state.listings.find((l) => l.id === listing.id);
      requireThat(
        !existing || existing.sellerId === actorId,
        'You cannot edit another seller’s listing.',
      );
      requireThat(
        listing.name.trim().length >= 2 && listing.name.trim().length <= 80,
        'Use a product name between 2 and 80 characters.',
      );
      requireThat(
        Number.isInteger(listing.price) && listing.price > 0 && listing.price <= 100000,
        'Enter a price between ₹0.01 and ₹1,000.',
      );
      requireThat(
        Number.isInteger(listing.stock) && listing.stock >= 0 && listing.stock <= 999,
        'Stock must be a whole number between 0 and 999.',
      );
      requireThat(categories.includes(listing.category), 'Choose a food category.');
      requireThat(listing.photo.length > 0, 'Add a photo of the packaged item.');
      if (existing) Object.assign(existing, listing, { name: listing.name.trim() });
      else state.listings.unshift({ ...listing, name: listing.name.trim() });
      break;
    }
    case 'stock': {
      const item = state.listings.find((l) => l.id === command.listingId);
      requireThat(item && item.sellerId === actorId, 'You can only update your own stock.');
      requireThat(
        Number.isInteger(command.stock) && command.stock >= 0 && command.stock <= 999,
        'Stock must be between 0 and 999.',
      );
      item.stock = command.stock;
      break;
    }
    case 'profile': {
      requireThat(
        command.name.trim().length >= 2 && command.name.trim().length <= 60,
        'Enter a name between 2 and 60 characters.',
      );
      requireThat(
        command.room.trim().length > 0 && command.room.trim().length <= 30,
        'Enter a room number (up to 30 characters).',
      );
      requireThat(
        state.hostels.some(
          (h) => h.id === command.hostelId && (h.active || h.id === actor.hostelId),
        ),
        'Choose an available hostel.',
      );
      requireThat(payments.includes(command.payment), 'Choose an accepted payment method.');
      requireThat(
        !command.sharePhone || /^\+?[0-9]{10,15}$/.test(command.phone),
        'Enter a valid phone number to share contact details.',
      );
      if (actor.hostelId !== command.hostelId) {
        state.favorites = state.favorites?.filter((f) => f.userId !== actorId);
        requireThat(
          !state.orders.some(
            (o) => activeOrder(o) && (o.buyerId === actorId || o.sellerId === actorId),
          ),
          'Complete or cancel your active orders before changing hostels.',
        );
        state.listings
          .filter((l) => l.sellerId === actorId)
          .forEach((l) => {
            l.published = false;
          });
        actor.open = false;
      }
      Object.assign(actor, {
        name: command.name.trim(),
        room: command.room.trim(),
        hostelId: command.hostelId,
        payment: command.payment,
        phone: command.phone,
        sharePhone: command.sharePhone,
      });
      state.onboarded = true;
      break;
    }
    case 'follow': {
      const seller = person(state, command.sellerId);
      requireThat(
        seller.id !== actorId && seller.hostelId === actor.hostelId,
        'Follow a seller in your hostel.',
      );
      const key = `${actorId}:${seller.id}`;
      state.follows = state.follows.includes(key)
        ? state.follows.filter((k) => k !== key)
        : [...state.follows, key];
      break;
    }
    case 'review': {
      const order = state.orders.find((o) => o.id === command.orderId);
      requireThat(
        order && order.buyerId === actorId && order.status === 'completed',
        'Only the buyer can review a completed purchase.',
      );
      requireThat(
        !state.reviews.some((r) => r.orderId === order.id),
        'You have already reviewed this order.',
      );
      requireThat(
        Number.isInteger(command.stars) && command.stars >= 1 && command.stars <= 5,
        'Choose a rating from 1 to 5.',
      );
      requireThat(command.text.length <= 500, 'Keep your review under 500 characters.');
      state.reviews.push({
        createdAt: now,
        orderId: order.id,
        buyerId: actorId,
        sellerId: order.sellerId,
        stars: command.stars,
        text: command.text.trim(),
      });
      break;
    }
    case 'message': {
      const order = state.orders.find((o) => o.id === command.orderId);
      requireThat(
        order && (order.buyerId === actorId || order.sellerId === actorId),
        'This chat belongs to the order participants.',
      );
      requireThat(
        command.text.trim().length > 0 && command.text.length <= 1000,
        'Write a message of up to 1,000 characters.',
      );
      state.messages.push({
        id: command.id,
        senderId: actorId,
        orderId: order.id,
        text: command.text.trim(),
        createdAt: now,
      });
      break;
    }
    case 'report':
      requireThat(
        Boolean(command.listingId) !== Boolean(command.reviewOrderId) &&
          (command.reviewOrderId
            ? state.reviews.some(
                (r) =>
                  r.orderId === command.reviewOrderId &&
                  (r.buyerId === actorId || person(state, r.sellerId).hostelId === actor.hostelId),
              )
            : state.listings.some(
                (l) => l.id === command.listingId && l.hostelId === actor.hostelId,
              )),
        'Choose a listing or review in your hostel.',
      );
      requireThat(command.reason.trim().length >= 3, 'Please describe the issue.');
      requireThat(
        !state.reports.some(
          (r) =>
            r.reporterId === actorId &&
            !r.resolved &&
            (command.listingId
              ? r.listingId === command.listingId
              : r.reviewOrderId === command.reviewOrderId),
        ),
        'You already have an open report for this item.',
      );
      state.reports.unshift({
        reviewOrderId: command.reviewOrderId,
        category: command.category ?? 'Other',
        status: 'open',
        createdAt: now,
        id: command.id,
        reporterId: actorId,
        listingId: command.listingId,
        reason: command.reason.trim().slice(0, 500),
        resolved: false,
      });
      break;
    case 'suspend': {
      requireThat(actor.admin, 'Administrator access is required.');
      const seller = person(state, command.sellerId);
      seller.suspended = command.suspended;
      if (command.suspended) {
        seller.open = false;
        state.orders
          .filter((o) => o.sellerId === seller.id && o.status === 'pending')
          .forEach((o) => {
            o.status = 'cancelled';
            o.reason = 'Seller is no longer accepting requests.';
          });
      }
      break;
    }
    case 'hostel':
      requireThat(actor.admin, 'Administrator access is required.');
      requireThat(
        command.name.trim().length >= 2 && command.name.trim().length <= 60,
        'Enter a hostel name between 2 and 60 characters.',
      );
      requireThat(
        !state.hostels.some((h) => h.name.toLowerCase() === command.name.trim().toLowerCase()),
        'That hostel already exists.',
      );
      state.hostels.push({ id: command.id, name: command.name.trim(), active: true });
      break;
    case 'hostelCreate':
    case 'hostelEdit': {
      requireThat(actor.admin, 'Administrator access is required.');
      const name = command.name.trim();
      const code = command.code.trim().toUpperCase();
      requireThat(
        name.length >= 2 && name.length <= 60,
        'Enter the official hostel name (2 to 60 characters).',
      );
      requireThat(
        /^[A-Z0-9][A-Z0-9-]{1,29}$/.test(code),
        'Enter a hostel code (2 to 30 letters, numbers or hyphens).',
      );
      requireThat(
        !state.hostels.some(
          (h) =>
            h.id !== command.id && (h.name.toLowerCase() === name.toLowerCase() || h.code === code),
        ),
        'That hostel already exists.',
      );
      const existing = state.hostels.find((h) => h.id === command.id);
      if (command.type === 'hostelCreate') {
        requireThat(!existing, 'That hostel already exists.');
        state.hostels.push({ id: command.id, name, code, active: false, staged: true });
      } else {
        requireThat(existing, 'Hostel not found.');
        Object.assign(existing, { name, code });
      }
      break;
    }
    case 'hostelStatus': {
      requireThat(actor.admin, 'Administrator access is required.');
      const hostel = state.hostels.find((h) => h.id === command.id);
      requireThat(hostel, 'Hostel not found.');
      requireThat(
        !command.active || Boolean(hostel.code),
        'Save the verified hostel code before activation.',
      );
      Object.assign(hostel, { active: command.active, staged: false });
      break;
    }
    case 'resolve': {
      requireThat(actor.admin, 'Administrator access is required.');
      const report = state.reports.find((r) => r.id === command.reportId);
      requireThat(report, 'Report not found.');
      report.resolved = true;
      report.status = 'resolved';
      break;
    }
  }
  return state;
}
