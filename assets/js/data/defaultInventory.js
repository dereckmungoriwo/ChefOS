/* Starting stock used the first time the POS runs (units per ingredient). */

const DEFAULT_INVENTORY = {
  // Breakfast ingredients
  flour: 20, eggs: 30, milk: 15, butter: 10, muffin: 10, ham: 8,
  hollandaise: 5, tortilla: 10, bacon: 15, bread: 20, berries: 12,
  vegetables: 25, avocado: 10, tomato: 20,
  
  // Main course ingredients
  beef_patty: 10, burger_bun: 10, lettuce: 20, cheese: 15, salmon: 8,
  lemon: 10, chicken: 12, pasta: 15, cream: 8, ribeye: 6, potato: 30,
  ribs: 5, bbq_sauce: 10, coleslaw: 8, fish: 10, batter: 12,
  
  // Salad ingredients
  parmesan: 10, croutons: 15, dressing: 12, feta: 8, olives: 10,
  mozzarella: 8, basil: 5, olive_oil: 10, quinoa: 8, carrots: 15,
  
  // Dessert ingredients
  chocolate: 15, ice_cream: 10, cream_cheese: 8, graham_cracker: 10,
  sugar: 20, mascarpone: 6, ladyfingers: 15, coffee: 10, cocoa: 8,
  apples: 15, pastry: 10, cinnamon: 8, vanilla: 6,
  
  // Drink ingredients
  oranges: 30, tea: 15, yogurt: 12, honey: 8, cola: 20, water: 50, ice: 100
};
