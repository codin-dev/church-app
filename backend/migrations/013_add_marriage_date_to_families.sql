-- Migration: Add marriage_date to families table
-- Date: 2025-10-06

-- Add marriage_date column to families table
ALTER TABLE families ADD COLUMN marriage_date DATE;

-- Note: This field is optional and can be updated later
