// STARTING catalog only. The first time the server runs, these products are copied
// into the database (see lib/catalog.js). After that, products, prices, photos and
// stock are all managed by the admin on the website (Admin > Store Manager) and
// changes to this file have no effect on a shop that has already started.
//
// Optional fields per product:
//   description  - shown in the product popup (these are simple placeholders: replace with real details)
//   sizes        - array; if present the buyer MUST pick one
//   colors       - array; if present the buyer MUST pick one
//   icon         - emoji shown when a product has no photo (photos are uploaded in the admin)

const SIZES_APPAREL = ["S", "M", "L", "XL", "XXL"];

const STORE_CATALOG = [
  { id: "uni-blazer", icon: "🧥", name: "College Blazer", category: "Dress", price: 1499, stock: 40,
    description: "College blazer for the GEHU uniform. Choose your size.",
    sizes: SIZES_APPAREL },
  { id: "uni-tie", icon: "👔", name: "GEHU Tie", category: "Dress", price: 199, stock: 100,
    description: "GEHU tie to go with the college uniform." },
  { id: "uni-shirt", icon: "👕", name: "Formal Shirt (White)", category: "Dress", price: 599, stock: 80,
    description: "White formal shirt to go with the college uniform. Choose your size.",
    sizes: SIZES_APPAREL },
  { id: "uni-id", icon: "🪪", name: "ID Card Lanyard", category: "Dress", price: 99, stock: 200,
    description: "Lanyard for your college ID card." },

  { id: "st-notebook", icon: "📓", name: "Ruled Notebook (200pg)", category: "Stationery", price: 60, stock: 300,
    description: "Ruled notebook, 200 pages." },
  { id: "st-fileset", icon: "🗂️", name: "File Folder Set (5pc)", category: "Stationery", price: 150, stock: 120,
    description: "Set of 5 file folders." },
  { id: "st-calc", icon: "🧮", name: "Scientific Calculator", category: "Stationery", price: 899, stock: 35,
    description: "Scientific calculator." },
  { id: "st-geo", icon: "📐", name: "Geometry Box", category: "Stationery", price: 220, stock: 60,
    description: "Geometry box." },

  { id: "pen-blue", icon: "🖊️", name: "Blue Ball Pen (Pack of 5)", category: "Pens", price: 75, stock: 250,
    description: "Pack of 5 blue ball pens." },
  { id: "pen-gel", icon: "✒️", name: "Premium Gel Pen", category: "Pens", price: 40, stock: 150,
    description: "Premium gel pen." },
  { id: "pen-highlight", icon: "🖍️", name: "Highlighter Set (4 colors)", category: "Pens", price: 130, stock: 90,
    description: "Set of 4 highlighters in different colors." },

  { id: "bk-firstyear", icon: "📚", name: "1st Year Core Book Set", category: "Books", price: 2499, stock: 25,
    description: "Core book set for 1st year students." },
  { id: "bk-labmanual", icon: "📗", name: "Lab Manual (Semester)", category: "Books", price: 249, stock: 70,
    description: "Lab manual for the semester." },
  { id: "bk-referenceguide", icon: "📘", name: "Reference Guide", category: "Books", price: 399, stock: 45,
    description: "Reference guide." },

  { id: "cl-hoodie", icon: "🧶", name: "GEHU Hoodie", category: "Clothes", price: 999, stock: 50,
    description: "GEHU hoodie. Choose your size and color.",
    sizes: SIZES_APPAREL, colors: ["Black", "Navy", "Grey"] },
  { id: "cl-tshirt", icon: "👚", name: "GEHU T-Shirt", category: "Clothes", price: 449, stock: 90,
    description: "GEHU t-shirt. Choose your size and color.",
    sizes: SIZES_APPAREL, colors: ["Black", "White", "Navy"] },
  { id: "cl-cap", icon: "🧢", name: "Campus Cap", category: "Clothes", price: 249, stock: 65,
    description: "Campus cap. Choose your color.",
    colors: ["Black", "Navy"] },
];

module.exports = { STORE_CATALOG };
