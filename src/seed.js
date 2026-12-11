// Sample data used ONLY when the database is empty.
// To load your real data from the old MySQL database, use:  npm run db:import -- path/to/omnimart_db.sql
const bcrypt = require('bcryptjs');

const CATEGORIES = [
  ['Electronics', 'electronics', 'https://images.unsplash.com/photo-1498049794561-7780e7231661?w=700&q=80', 'Smartphones, laptops, headphones, smartwatches and the latest tech gadgets.'],
  ['Fashion', 'fashion', 'https://images.unsplash.com/photo-1445205170230-053b83016050?w=700&q=80', "Men's and women's clothing, footwear and accessories."],
  ['Home & Living', 'home', 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=700&q=80', 'Furniture, home decor and kitchen essentials.'],
  ['Sports', 'sports', 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=700&q=80', 'Gym equipment, yoga accessories and outdoor gear.'],
  ['Books', 'books', 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=700&q=80', 'Bestsellers, textbooks, fiction and non-fiction.'],
  ['Beauty', 'beauty', 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=700&q=80', 'Skincare, makeup, hair care and wellness.'],
];

// name, description, price, original_price, category, brand, image, stock, rating, reviews_count, is_featured
const PRODUCTS = [
  ['iPhone 15 (128 GB)', 'Dynamic Island, 48MP main camera and USB-C. A16 Bionic chip with all-day battery life.', 69999, 79900, 'electronics', 'Apple', 'images/iphone.jpg', 25, 4.6, 2841, 1],
  ['Ultrabook Laptop 14"', 'Thin and light 14-inch laptop with 16 GB RAM, 512 GB SSD and a full-HD IPS display.', 54990, 64990, 'electronics', 'OmniTech', 'images/laptop.jpg', 15, 4.4, 932, 1],
  ['Wireless Over-Ear Headphones', 'Active noise cancellation, 40-hour battery life and plush memory-foam ear cushions.', 2999, 5999, 'electronics', 'SoundMax', 'images/headphones.jpg', 60, 4.3, 1567, 1],
  ['Smartwatch Pro', 'AMOLED display, heart-rate and SpO2 tracking, 100+ sports modes and 7-day battery.', 3499, 6999, 'electronics', 'FitPulse', 'images/smartwatch.jpg', 40, 4.2, 1203, 1],
  ['Classic Black Crew T-Shirt', '100% combed cotton, regular fit, everyday essential.', 499, 999, 'fashion', 'UrbanWear', 'images/i.jpg', 120, 4.1, 688, 0],
  ['Mint Green Cotton T-Shirt', 'Soft breathable cotton tee in a fresh mint colour.', 449, 899, 'fashion', 'UrbanWear', 'images/laptop.jpg.jpg', 90, 4.0, 341, 0],
  ['Graphic Tee', 'Relaxed-fit printed t-shirt, pairs perfectly with a denim jacket.', 599, 1199, 'fashion', 'StreetLab', 'images/tshirt.jpg', 80, 4.2, 455, 0],
  ['Denim Trucker Jacket', 'Classic washed-denim jacket with button front and chest pockets.', 1899, 3499, 'fashion', 'StreetLab', 'images/product3.jpg', 35, 4.4, 512, 1],
  ['Slim Fit Jeans', 'Stretch denim slim-fit jeans with a mid-rise waist.', 1299, 2499, 'fashion', 'DenimCo', 'images/jeans.jpg', 70, 4.3, 980, 0],
  ['Winter Puffer Jacket', 'Water-resistant quilted jacket with warm insulated lining.', 2499, 4999, 'fashion', 'NorthPeak', 'images/jacket.jpg', 30, 4.5, 402, 0],
  ['Running Shoes', 'Lightweight cushioned running shoes with breathable mesh upper.', 2199, 3999, 'fashion', 'StrideX', 'images/shoes.jpg', 50, 4.4, 1320, 1],
  ['3-Seater Fabric Sofa', 'Modern 3-seater sofa with solid wood frame and high-density foam.', 18999, 29999, 'home', 'CasaLiving', 'images/sofa.jpg', 8, 4.3, 214, 1],
  ['Pendant Ceiling Lamp', 'Matte black metal pendant lamp, ideal for dining and living rooms.', 1499, 2499, 'home', 'Lumina', 'images/lamp.jpg', 45, 4.2, 167, 0],
  ['Vintage Pocket Watch', 'Classic analog pocket watch with chain - a timeless gift.', 999, 1999, 'home', 'TimeCraft', 'images/clock.jpg', 25, 4.1, 98, 0],
  ['Non-Stick Cookware Set (5 pc)', 'Induction-ready non-stick pans and pots with glass lids.', 3299, 5999, 'home', 'ChefPro', 'images/cookware.jpg', 20, 4.4, 640, 1],
  ['Yoga Mat 6 mm', 'Anti-slip TPE yoga mat with carry strap.', 799, 1499, 'sports', 'FlexFit', 'https://images.unsplash.com/photo-1601925260368-ae2f83cf8b7f?w=600&q=80', 100, 4.5, 2210, 0],
  ['Adjustable Dumbbells (10 kg pair)', 'Chrome-plated adjustable dumbbell set for home workouts.', 1999, 3499, 'sports', 'IronCore', 'https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?w=600&q=80', 40, 4.3, 765, 0],
  ['Atomic Habits (Paperback)', 'An easy and proven way to build good habits and break bad ones.', 399, 799, 'books', 'Penguin', 'https://images.unsplash.com/photo-1544947950-fa07a98d237f?w=600&q=80', 200, 4.8, 5120, 1],
  ['Vitamin C Face Serum', 'Brightening serum with 10% vitamin C and hyaluronic acid.', 549, 999, 'beauty', 'GlowLab', 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=600&q=80', 150, 4.2, 1876, 0],
];

async function seed(db) {
  const admin = bcrypt.hashSync('rohan', 10);
  const vendor = bcrypt.hashSync('aman', 10);
  const stmts = [
    { sql: "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'admin')", args: ['Rohan Devadiga', 'rohandevadiga@gmail.com', admin] },
    { sql: "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'vendor')", args: ['Aman', 'aman@gmail.com', vendor] },
    ...CATEGORIES.map(c => ({ sql: 'INSERT OR IGNORE INTO categories (name, slug, image, description) VALUES (?, ?, ?, ?)', args: c })),
    // Older products first so "newest first" ordering keeps featured items on top
    ...PRODUCTS.map((p, i) => ({
      sql: `INSERT INTO products (name, description, price, original_price, category, brand, image, stock, rating, reviews_count, is_featured, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`,
      args: [...p, `-${PRODUCTS.length - i} minutes`],
    })),
  ];
  await db.batch(stmts, 'write');
}

module.exports = { seed, CATEGORIES, PRODUCTS };
