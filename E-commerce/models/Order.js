const mongoose = require("mongoose");

const VALID_ORDER_STATUSES = ["Pending", "Processing", "Shipped", "Delivered", "Cancelled"];

// Subdocument schema for each ordered product
const orderProductSchema = new mongoose.Schema(
    {
        productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Product",
            required: [true, "productId is required"]
        },
        quantity: {
            type: Number,
            required: [true, "quantity is required"],
            min: [1, "Quantity must be at least 1"]
        },
        price: {
            type: Number,
            required: [true, "price is required"],
            min: [0, "Price cannot be negative"]
        }
    },
    { _id: false }
);

// Define the Order schema
const orderSchema = new mongoose.Schema({
    userName: {
        type: String,
        required: [true, "userName is required"],
        trim: true
    },

    products: {
        type: [orderProductSchema],
        required: [true, "products are required"],
        validate: {
            validator: (items) => Array.isArray(items) && items.length > 0,
            message: "Order must contain at least one product"
        }
    },

    totalAmount: {
        type: Number,
        required: [true, "totalAmount is required"],
        min: [0, "totalAmount cannot be negative"]
    },

    orderStatus: {
        type: String,
        enum: {
            values: VALID_ORDER_STATUSES,
            message: `orderStatus must be one of: ${VALID_ORDER_STATUSES.join(", ")}`
        },
        default: "Pending"
    },

    orderDate: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("Order", orderSchema);
module.exports.VALID_ORDER_STATUSES = VALID_ORDER_STATUSES;
