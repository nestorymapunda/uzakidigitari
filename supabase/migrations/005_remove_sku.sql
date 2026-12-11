-- ============================================================
-- UZA KIDIGITALI — Migration 005: Remove SKU Column
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor)
-- ============================================================
-- SKU is no longer used in the product registration workflow.
-- Products are identified by their UUID (id).
-- Stock/quantity is captured at product creation time and stored
-- in the inventory table (quantity_on_hand).
-- ============================================================

-- Step 1: Drop the unique constraint that was causing duplicate key errors
ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_business_id_sku_key;

-- Step 2: Drop the sku column (nullable — no data loss for existing products)
ALTER TABLE public.products
  DROP COLUMN IF EXISTS sku;

-- Verification queries (run these to confirm success):
-- SELECT constraint_name FROM information_schema.table_constraints
--   WHERE table_name = 'products' AND constraint_name = 'products_business_id_sku_key';
-- → Should return 0 rows
--
-- SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'products' AND column_name = 'sku';
-- → Should return 0 rows
