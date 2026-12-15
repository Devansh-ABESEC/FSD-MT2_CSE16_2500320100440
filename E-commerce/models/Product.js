
const mongoose = require("mongoose");

// Define the Product schema
const productSchema = new mongoose.Schema({
    productName: {
        type: String,
        required: true
    },

    category: {
        type: String,
        required: true
    },

    price: {
        type: Number,
        required: true,
        min: 0.01
    },

    stock: {
        type: Number,
        required: true,
        min: 0
    },

    description: {
        type: String
    },

    createdAt: {
        type: Date,
        default: Date.now
    }
});

// Create and export Product model
module.exports = mongoose.model("Product", productSchema);
