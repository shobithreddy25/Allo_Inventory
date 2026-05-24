/**
 * Concurrency Test Script
 * 
 * Simulates a high-traffic checkout race condition by launching 10 simultaneous 
 * reservation requests to the Next.js API for the last remaining unit of a product.
 * 
 * Usage:
 * 1. Start your local dev server: `npm run dev`
 * 2. Run this script in a separate terminal: `node scripts/test-concurrency.js`
 */

async function runTest() {
  const baseUrl = 'http://localhost:3000';
  console.log('🚀 Starting Concurrency Stress Test...');
  console.log(`📡 Connecting to local dev server at: ${baseUrl}`);

  try {
    // 1. Fetch products to discover a product with low stock
    const productsRes = await fetch(`${baseUrl}/api/products`);
    if (!productsRes.ok) {
      throw new Error(`Could not fetch products (HTTP ${productsRes.status}). Is your dev server running on port 3000?`);
    }

    const products = await productsRes.json();
    if (products.length === 0) {
      console.log('❌ No products found in the database. Please seed the database first.');
      return;
    }

    // Find the first product with a warehouse that has stock
    let targetProduct = null;
    let targetWarehouse = null;

    for (const prod of products) {
      const stockWithUnits = prod.stocks.find(s => s.available > 0);
      if (stockWithUnits) {
        targetProduct = prod;
        targetWarehouse = stockWithUnits;
        break;
      }
    }

    if (!targetProduct || !targetWarehouse) {
      console.log('❌ No products with available stock were found. Cannot run race condition test.');
      return;
    }

    console.log(`\n📦 Target SKU: "${targetProduct.name}"`);
    console.log(`📍 Warehouse: "${targetWarehouse.warehouseName}" (${targetWarehouse.location})`);
    console.log(`⚡ Available Stock: ${targetWarehouse.available} units`);
    console.log(`🔥 Launching 10 concurrent requests to reserve 1 unit each simultaneously...\n`);

    // 2. Prepare 10 concurrent HTTP requests
    const requestPromises = [];
    const payload = {
      productId: targetProduct.id,
      warehouseId: targetWarehouse.warehouseId,
      units: 1
    };

    for (let i = 1; i <= 10; i++) {
      const idempotencyKey = `race_test_req_${i}_${Date.now()}`;
      
      const req = fetch(`${baseUrl}/api/reservations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify(payload)
      })
      .then(async (res) => {
        const body = await res.json();
        return {
          requestIndex: i,
          status: res.status,
          body
        };
      })
      .catch((err) => {
        return {
          requestIndex: i,
          status: 'ERROR',
          error: err.message
        };
      });

      requestPromises.push(req);
    }

    // 3. Fire all requests concurrently!
    const results = await Promise.all(requestPromises);

    // 4. Summarize and print results
    let successCount = 0;
    let conflictCount = 0;
    let otherCount = 0;

    console.log('📊 ====== CONCURRENT REQUESTS RESULTS ======');
    results.forEach((res) => {
      if (res.status === 201) {
        successCount++;
        console.log(`✅ Request #${res.requestIndex}: 201 Created - Hold Secured! (Reservation ID: ${res.body.reservation?.id})`);
      } else if (res.status === 409) {
        conflictCount++;
        console.log(`❌ Request #${res.requestIndex}: 409 Conflict - ${res.body.error}`);
      } else {
        otherCount++;
        console.log(`⚠️ Request #${res.requestIndex}: HTTP ${res.status} - ${JSON.stringify(res.body || res.error)}`);
      }
    });

    console.log('\n📈 ====== CONCURRENCY REPORT ======');
    console.log(`- Total Requests Fired: 10`);
    console.log(`- Successful Holds Secured (201): ${successCount}`);
    console.log(`- Blocked Double-Sells (409): ${conflictCount}`);
    
    if (targetWarehouse.available === 1) {
      if (successCount === 1 && conflictCount === 9) {
        console.log('\n🏆 SUCCESS: Race-condition-free! Exactly 1 request succeeded for the 1 unit of stock, and 9 were safely blocked.');
      } else {
        console.log('\n⚠️ WARNING: Concurrency check did not meet standard expectations (1 success, 9 failures). Ensure database transactions are isolated.');
      }
    } else {
      console.log(`\nℹ️ Info: Target stock was ${targetWarehouse.available}. Succeeded: ${successCount}. Conflicts: ${conflictCount}.`);
    }

  } catch (err) {
    console.error('\n❌ Test execution failed:', err.message);
    console.log('💡 Tip: Make sure your Next.js application is running locally by executing "npm run dev" before running this test.');
  }
}

runTest();
