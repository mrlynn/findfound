#!/bin/bash

# Create icons directory if it doesn't exist
mkdir -p icons

# Generate icons in different sizes
# For Chrome Web Store, we need at least: 16x16, 48x48, 128x128
convert -background none icon.svg icons/icon16.png -resize 16x16
convert -background none icon.svg icons/icon32.png -resize 32x32
convert -background none icon.svg icons/icon48.png -resize 48x48
convert -background none icon.svg icons/icon128.png -resize 128x128

echo "Icons generated successfully in the icons directory"