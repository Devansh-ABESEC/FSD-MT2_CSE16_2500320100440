
const mongoose = require("mongoose");

// Define the Product schema
const productSchema = new mongoose.Schema({
    productName: {
        type: String,
        required: [true, "productName is required"],
        trim: true
    },

    category: {
        type: String,
        required: [true, "category is required"],
        trim: true
    },

    price: {
        type: Number,
        required: [true, "price is required"],
        validate: {
            validator: (value) => value > 0,
            message: "Price must be greater than zero"
        }
    },

    stock: {
        type: Number,
        required: [true, "stock is required"],
        min: [0, "Stock cannot be negative"]
    },

    description: {
        type: String,
        trim: true
    },

    createdAt: {
        type: Date,
        default: Date.now
    }
});

// Create and export Product model
module.exports = mongoose.model("Product", productSchema);
