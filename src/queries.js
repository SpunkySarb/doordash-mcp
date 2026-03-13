const SEARCH_AUTOCOMPLETE = `query autocompleteFacetFeed($query: String!) {
  autocompleteFacetFeed(query: $query) {
    body {
      id
      body {
        id
        component { id category }
        text { title subtitle description }
        images { main { uri } accessory { local } }
        events { click { name data } }
        custom
        logging
      }
    }
  }
}`;

const HOME_FEED = `query homePageFacetFeed($cursor: String, $filterQuery: String) {
  homePageFacetFeed(cursor: $cursor, filterQuery: $filterQuery) {
    body {
      id
      header { text { title } }
      body {
        id
        component { id category }
        text { title subtitle description custom { key value } }
        images { main { uri } }
        events { click { name data } }
        custom
      }
    }
    page { next { name data } }
  }
}`;

const STORE_PAGE_FEED = `query storepageFeed($storeId: ID!, $menuId: ID, $fulfillmentType: FulfillmentType, $cursor: String) {
  storepageFeed(storeId: $storeId, menuId: $menuId, fulfillmentType: $fulfillmentType, cursor: $cursor) {
    storeHeader {
      id name description priceRange priceRangeDisplayString
      offersDelivery offersPickup isDashpassPartner
      address { displayAddress lat lng }
      deliveryFeeLayout { title displayDeliveryFee }
      deliveryTimeLayout { title subtitle }
      pickupTimeLayout { title }
      ratings { numRatingsDisplayString averageRating }
      storeTagsList { type name custom }
      status {
        delivery { isAvailable minutes }
        pickup { isAvailable minutes }
      }
    }
    itemLists {
      id name description
      items {
        id name description price imageUrl
        displayPrice strikethroughPrice nextCursor
        itemTagsList { tagType localizedName }
        badges { text type isDashpass placement backgroundColor }
      }
    }
  }
}`;

const ADD_CART_ITEM = `mutation addCartItem($addCartItemInput: AddCartItemInput!, $fulfillmentContext: FulfillmentContextInput!, $cartContext: CartContextInput, $returnCartFromOrderService: Boolean, $monitoringContext: MonitoringContextInput, $shouldKeepOnlyOneActiveCart: Boolean) {
  addCartItemV2(
    addCartItemInput: $addCartItemInput
    fulfillmentContext: $fulfillmentContext
    cartContext: $cartContext
    returnCartFromOrderService: $returnCartFromOrderService
    monitoringContext: $monitoringContext
    shouldKeepOnlyOneActiveCart: $shouldKeepOnlyOneActiveCart
  ) {
    id subtotal currencyCode
    restaurant { id name slug }
    orders {
      orderItems {
        id quantity
        priceOfTotalQuantity
        item { id name price imageUrl }
      }
    }
  }
}`;

const REMOVE_CART_ITEM = `mutation removeCartItem($cartId: ID!, $itemId: ID!, $returnCartFromOrderService: Boolean, $monitoringContext: MonitoringContextInput, $cartContext: CartContextInput) {
  removeCartItemV2(
    cartId: $cartId
    itemId: $itemId
    returnCartFromOrderService: $returnCartFromOrderService
    monitoringContext: $monitoringContext
    cartContext: $cartContext
  ) {
    id subtotal currencyCode
    restaurant { id name }
    orders {
      orderItems {
        id quantity
        priceOfTotalQuantity
        item { id name price }
      }
    }
  }
}`;

const LIST_CARTS = `query listCarts {
  listCarts {
    carts {
      id
      store { id name coverImgUrl }
      fulfillmentType
      creator { id firstName lastName }
      cartStatus
      subtotal
      currencyCode
      orderItems {
        id quantity
        item { id name price imageUrl }
        priceOfTotalQuantity
      }
    }
  }
}`;

const ORDER_HISTORY = `query getConsumerOrdersWithDetails($offset: Int!, $limit: Int!, $includeCancelled: Boolean) {
  getConsumerOrdersWithDetails(offset: $offset, limit: $limit, includeCancelled: $includeCancelled) {
    id orderUuid createdAt submittedAt fulfilledAt
    isPickup fulfillmentType isReorderable
    deliveryAddress { formattedAddress }
    orders {
      items {
        name quantity price imageUrl
        options { name quantity }
      }
    }
    store { id name coverSquareImgUrl }
    paymentLineItems { money { displayString } type }
  }
}`;

const GET_ADDRESSES = `query getAvailableAddresses {
  getAvailableAddresses {
    id addressId street city subpremise state zipCode country
    lat lng timezone shortname printableAddress
  }
}`;

const ITEM_RECOMMENDATIONS = `query itemRecommendationsV2($itemRecommendationsRequestInputV2: GetItemRecommendationsRequestInputV2!) {
  itemRecommendationsV2(itemRecommendationsRequestInput: $itemRecommendationsRequestInputV2) {
    title
    recommendedItems {
      id name image price description
      quickAddContext { isEligible price { unitAmount displayString } }
    }
  }
}`;

module.exports = {
  SEARCH_AUTOCOMPLETE,
  HOME_FEED,
  STORE_PAGE_FEED,
  ADD_CART_ITEM,
  REMOVE_CART_ITEM,
  LIST_CARTS,
  ORDER_HISTORY,
  GET_ADDRESSES,
  ITEM_RECOMMENDATIONS,
};
