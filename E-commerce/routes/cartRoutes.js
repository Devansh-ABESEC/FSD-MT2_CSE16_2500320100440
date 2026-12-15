const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Cart = require("../models/Cart");
const Product = require("../models/Product");

/**
 * Validate that quantity is a positive whole number.
 * Returns an error message string if invalid, or null if valid.
 */
function validateQuantity(quantity) {
    if (quantity === undefined || quantity === null || quantity === "") {
        return "Quantity is required";
    }
    if (typeof quantity !== "number" || !Number.isFinite(quantity)) {
        return "Quantity must be a valid number";
    }
    if (quantity <= 0) {
        return "Quantity must be greater than zero";
    }
    if (!Number.isInteger(quantity)) {
        return "Quantity must be a whole number";
    }
    return null;
}

/**
 * Verify that the referenced product exists and has enough stock
 * for the requested quantity.
 */
async function checkProductAvailability(productId, requestedQuantity) {
    const product = await Product.findById(productId);

    if (!product) {
        return { status: 404, error: "Product not found" };
    }

    if (product.stock <= 0) {
        return { status: 400, error: "Product is out of stock" };
    }

    if (requestedQuantity > product.stock) {
        return {
            status: 400,
            error: `Requested quantity (${requestedQuantity}) exceeds available stock (${product.stock})`
        };
    }

    return { product };
}

// 1. POST /api/cart - Add a product to the shopping cart
router.post("/", async (req, res) => {
    try {
        const { userName, productId, quantity } = req.body || {};

        if (typeof userName !== "string" || !userName.trim()) {
            return res.status(400).json({ message: "userName is required" });
        }

        if (!productId) {
            return res.status(400).json({ message: "productId is required" });
        }

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({ message: "Invalid productId" });
        }

        const quantityError = validateQuantity(quantity);
        if (quantityError) {
            return res.status(400).json({ message: quantityError });
        }

        const availability = await checkProductAvailability(productId, quantity);
        if (availability.error) {
            return res.status(availability.status).json({ message: availability.error });
        }

        const cartItem = new Cart({
            userName: userName.trim(),
            productId,
            quantity
        });

        const savedCartItem = await cartItem.save();

        res.status(201).json({
            message: "Product added to cart successfully",
            cartItem: savedCartItem
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }
        res.status(500).json({ message: error.message });
    }
});

// 2. GET /api/cart/:userName - Retrieve all cart items for a user with populated product details
router.get("/:userName", async (req, res) => {
    try {
        const userName = req.params.userName.trim();

        if (!userName) {
            return res.status(400).json({ message: "userName is required" });
        }

        const cartItems = await Cart.find({ userName }).populate("productId");

        res.status(200).json(cartItems);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// 3. PUT /api/cart/:id - Update the quantity of a cart item
router.put("/:id", async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid cart item ID" });
        }

        const { quantity } = req.body || {};
        const quantityError = validateQuantity(quantity);
        if (quantityError) {
            return res.status(400).json({ message: quantityError });
        }

        const cartItem = await Cart.findById(req.params.id);
        if (!cartItem) {
            return res.status(404).json({ message: "Cart item not found" });
        }

        const availability = await checkProductAvailability(cartItem.productId, quantity);
        if (availability.error) {
            return res.status(availability.status).json({ message: availability.error });
        }

        cartItem.quantity = quantity;
        const updatedCartItem = await cartItem.save();

        res.status(200).json({
            message: "Cart item updated successfully",
            cartItem: updatedCartItem
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }
        res.status(500).json({ message: error.message });
    }
});

// 4. DELETE /api/cart/:id - Remove an item from the shopping cart
router.delete("/:id", async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid cart item ID" });
        }

        const deletedCartItem = await Cart.findByIdAndDelete(req.params.id);
        if (!deletedCartItem) {
            return res.status(404).json({ message: "Cart item not found" });
        }

        res.status(200).json({
            message: "Cart item removed successfully"
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
