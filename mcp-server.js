const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");
const { graphql, closeBrowser, getPage, getBrowser } = require("./src/browser");
const { EMAIL } = require("./src/config");
const queries = require("./src/queries");

const server = new McpServer({
  name: "doordash",
  version: "1.0.0",
});

// ── Login Tools ──

server.tool(
  "login_check",
  "Check if the DoorDash session is active",
  {},
  async () => {
    try {
      const result = await graphql("getAvailableAddresses", queries.GET_ADDRESSES, {});
      const addrs = result?.data?.getAvailableAddresses;
      if (addrs && addrs.length > 0) {
        return { content: [{ type: "text", text: `Logged in as ${EMAIL}. Session is active.` }] };
      }
      return { content: [{ type: "text", text: "Not logged in. Run 'node login.js' to authenticate." }] };
    } catch (err) {
      return { content: [{ type: "text", text: `Not logged in: ${err.message}` }] };
    }
  }
);

// ── Search Tools ──

server.tool(
  "search_restaurants",
  "Search for restaurants and food on DoorDash",
  { query: z.string().describe("Search query (e.g. 'pizza', 'sushi', 'McDonald\\'s')") },
  async ({ query }) => {
    const result = await graphql("autocompleteFacetFeed", queries.SEARCH_AUTOCOMPLETE, { query });

    const sections = result?.data?.autocompleteFacetFeed?.body || [];
    const results = [];

    for (const section of sections) {
      for (const item of section.body || []) {
        const t = item.text || {};
        let storeId = null;
        let custom = {};
        try { custom = JSON.parse(item.custom || "{}"); storeId = custom.store_id; } catch {}

        if (t.title) {
          const badges = (custom.badges || []).filter((b) => b.text).map((b) => b.text);
          results.push({
            name: t.title,
            description: t.description || null,
            distance: t.subtitle || null,
            storeId,
            rating: custom.rating?.average || null,
            deals: badges.length > 0 ? badges : undefined,
            type: custom.result_type || (storeId ? "store" : "query_suggestion"),
          });
        }
      }
    }

    return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }] };
  }
);

// ── Store / Menu Tools ──

server.tool(
  "get_store_menu",
  "Get a store's full menu with items and prices",
  {
    storeId: z.string().describe("Store ID from search results"),
    menuId: z.string().optional().describe("Menu ID (optional)"),
  },
  async ({ storeId, menuId }) => {
    const result = await graphql("storepageFeed", queries.STORE_PAGE_FEED, {
      storeId,
      menuId,
      fulfillmentType: "Delivery",
    });

    const feed = result?.data?.storepageFeed;
    const header = feed?.storeHeader;

    const promos = (header?.storeTagsList || [])
      .filter((t) => t.type === "PROMOTION" || t.type === "OFFER" || (t.custom && t.custom.includes("promo")))
      .map((t) => t.name);

    const store = header
      ? {
          id: header.id,
          name: header.name,
          description: header.description,
          priceRange: header.priceRangeDisplayString,
          rating: header.ratings?.averageRating,
          numRatings: header.ratings?.numRatingsDisplayString,
          deliveryTime: header.deliveryTimeLayout?.title,
          deliveryFee: header.deliveryFeeLayout?.displayDeliveryFee,
          pickupTime: header.pickupTimeLayout?.title,
          isDashpass: header.isDashpassPartner,
          promos: promos.length > 0 ? promos : undefined,
        }
      : null;

    const categories = (feed?.itemLists || []).map((list) => ({
      id: list.id,
      name: list.name,
      items: (list.items || []).map((item) => {
        const badges = (item.badges || []).filter((b) => b.text).map((b) => b.text);
        const deal = item.strikethroughPrice && item.strikethroughPrice > 0
          ? { originalPrice: `$${(item.strikethroughPrice / 100).toFixed(2)}` }
          : undefined;

        return {
          id: item.id,
          name: item.name,
          description: item.description,
          price: item.price,
          priceDisplay: item.displayPrice || (item.price ? `$${(item.price / 100).toFixed(2)}` : null),
          deal,
          badges: badges.length > 0 ? badges : undefined,
          tags: (item.itemTagsList || []).map((t) => t.localizedName),
        };
      }),
    }));

    return {
      content: [{ type: "text", text: JSON.stringify({ store, categories }, null, 2) }],
    };
  }
);

// ── Cart Tools ──

server.tool(
  "add_to_cart",
  "Add an item to your DoorDash cart",
  {
    storeId: z.string().describe("Store ID"),
    menuId: z.string().describe("Menu ID"),
    itemId: z.string().describe("Item ID from the menu"),
    itemName: z.string().describe("Item name"),
    unitPrice: z.number().describe("Price in cents (e.g. 1540 for $15.40)"),
    quantity: z.number().default(1).describe("Quantity to add"),
    currency: z.string().default("USD").describe("Currency code (e.g. USD, CAD)"),
  },
  async ({ storeId, menuId, itemId, itemName, unitPrice, quantity, currency }) => {
    const result = await graphql("addCartItem", queries.ADD_CART_ITEM, {
      addCartItemInput: {
        storeId, menuId, itemId, itemName, quantity,
        nestedOptions: "[]", specialInstructions: null,
        substitutionPreference: "substitute", isBundle: false,
        bundleType: "BUNDLE_TYPE_UNSPECIFIED", unitPrice, cartId: "", currency,
      },
      fulfillmentContext: { shouldUpdateFulfillment: false, fulfillmentType: null },
      monitoringContext: { isGroup: false },
      cartContext: {},
      returnCartFromOrderService: false,
      shouldKeepOnlyOneActiveCart: false,
    });

    const cart = result?.data?.addCartItemV2;
    if (!cart) return { content: [{ type: "text", text: "Failed to add item" }] };

    const items = [];
    for (const order of cart.orders || []) {
      for (const oi of order.orderItems || []) {
        items.push({
          name: oi.item?.name, quantity: oi.quantity,
          total: oi.priceOfTotalQuantity,
          totalDisplay: `$${(oi.priceOfTotalQuantity / 100).toFixed(2)}`,
        });
      }
    }

    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          cartId: cart.id, store: cart.restaurant?.name,
          subtotal: cart.subtotal,
          subtotalDisplay: `$${(cart.subtotal / 100).toFixed(2)}`,
          currency: cart.currencyCode, items,
        }, null, 2),
      }],
    };
  }
);

server.tool(
  "remove_from_cart",
  "Remove an item from your DoorDash cart",
  {
    cartId: z.string().describe("Cart ID"),
    itemId: z.string().describe("Order item ID to remove"),
  },
  async ({ cartId, itemId }) => {
    const result = await graphql("removeCartItem", queries.REMOVE_CART_ITEM, {
      cartId, itemId, returnCartFromOrderService: false,
      monitoringContext: { isGroup: false },
      cartContext: { deleteBundleCarts: false },
    });

    const cart = result?.data?.removeCartItemV2;
    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          cartId: cart?.id,
          subtotal: cart?.subtotal,
          subtotalDisplay: cart?.subtotal ? `$${(cart.subtotal / 100).toFixed(2)}` : "empty",
        }, null, 2),
      }],
    };
  }
);

server.tool(
  "list_carts",
  "List all active DoorDash carts",
  {},
  async () => {
    const result = await graphql("listCarts", queries.LIST_CARTS, {});

    const carts = (result?.data?.listCarts?.carts || []).map((cart) => ({
      cartId: cart.id, store: cart.store?.name, storeId: cart.store?.id,
      subtotal: cart.subtotal,
      subtotalDisplay: cart.subtotal ? `$${(cart.subtotal / 100).toFixed(2)}` : "$0",
      currency: cart.currencyCode, status: cart.cartStatus,
      items: (cart.orderItems || []).map((oi) => ({
        id: oi.id, name: oi.item?.name, quantity: oi.quantity, total: oi.priceOfTotalQuantity,
      })),
    }));

    return { content: [{ type: "text", text: JSON.stringify(carts, null, 2) }] };
  }
);

// ── Order History ──

server.tool(
  "order_history",
  "Get recent DoorDash order history",
  { limit: z.number().default(5).describe("Number of orders to fetch") },
  async ({ limit }) => {
    const result = await graphql("getConsumerOrdersWithDetails", queries.ORDER_HISTORY, {
      offset: 0, limit, includeCancelled: false,
    });

    const orders = (result?.data?.getConsumerOrdersWithDetails || []).map((order) => ({
      id: order.orderUuid,
      date: order.submittedAt || order.createdAt,
      store: order.store?.name, storeId: order.store?.id,
      isReorderable: order.isReorderable,
      items: (order.orders || []).flatMap((o) =>
        (o.items || []).map((item) => ({
          name: item.name, quantity: item.quantity, price: item.price,
        }))
      ),
    }));

    return { content: [{ type: "text", text: JSON.stringify(orders, null, 2) }] };
  }
);

// ── Start Server ──

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);

process.on("SIGINT", async () => { await closeBrowser(); process.exit(0); });
process.on("SIGTERM", async () => { await closeBrowser(); process.exit(0); });
