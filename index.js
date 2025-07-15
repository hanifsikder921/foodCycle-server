const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

const admin = require("firebase-admin");

// Load .env file
dotenv.config();
const stripe = require("stripe")(process.env.PAYMENT_GATEWAY_KEY);

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

const decodedKey = Buffer.from(process.env.FB_SERVICE_KEY, "base64").toString(
  "utf8"
);
const serviceAccount = JSON.parse(decodedKey);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

// MongoDB Connection
const uri = process.env.DB_URI;
if (!uri) {
  console.error(
    "MongoDB URI is not set. Please set the DB_URI environment variable."
  );
  process.exit(1);
}

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // Connect the client to the server (optional starting in v4.7)
    // await client.connect();

    const db = client.db("FoodCycle");
    const usersCollection = db.collection("users");
    const charityRequestCollection = db.collection("charityRequests");
    const donationCollection = db.collection("donations");
    const donationRequestsCollection = db.collection("donationRequests");
    const paymentsCollection = db.collection("payments");
    const favoritesCollection = db.collection("favorites");
    const reviewsCollection = db.collection("reviews");

    // custom middlewares
    const verifyFBToken = async (req, res, next) => {
      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return res.status(401).send({ message: "unauthorized access" });
      }
      const token = authHeader.split(" ")[1];
      if (!token) {
        return res.status(401).send({ message: "unauthorized access" });
      }

      // verify the token
      try {
        const decoded = await admin.auth().verifyIdToken(token);
        req.decoded = decoded;
        next();
      } catch (error) {
        return res.status(403).send({ message: "forbidden access" });
      }
    };

    // Admin Verify
    const verifyAdmin = async (req, res, next) => {
      const email = req.decoded.email;
      const query = { email };
      const user = await usersCollection.findOne(query);
      if (!user || user.role !== "admin") {
        return res.status(403).send({ message: "forbidden access" });
      }
      next();
    };
    // Admin Verify
    const verifyRestaurent = async (req, res, next) => {
      const email = req.decoded.email;
      const query = { email };
      const user = await usersCollection.findOne(query);
      if (!user || user.role !== "restaurant") {
        return res.status(403).send({ message: "forbidden access" });
      }
      next();
    };

    // Post User in Database
    app.post("/users", async (req, res) => {
      const email = req.body.email;
      const userExists = await usersCollection.findOne({ email });
      if (userExists) {
        return res
          .status(200)
          .send({ message: "User already exists", inserted: false });
      }
      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.send(result);
    });

    // GET: Get user role by email
    app.get("/users/:email/role", async (req, res) => {
      try {
        const email = req.params.email;

        if (!email) {
          return res.status(400).send({ message: "Email is required" });
        }

        const user = await usersCollection.findOne({ email });

        if (!user) {
          return res.status(404).send({ message: "User not found" });
        }

        res.send({ role: user.role || "user" });
      } catch (error) {
        console.error("Error getting user role:", error);
        res.status(500).send({ message: "Failed to get role" });
      }
    });

    // GET all users
    app.get("/users", verifyFBToken, verifyAdmin, async (req, res) => {
      const users = await usersCollection.find().toArray();
      res.send(users);
    });

    // PATCH user role
    app.patch(
      "/users/role/:id",
      verifyFBToken,
      verifyAdmin,
      async (req, res) => {
        const id = req.params.id;
        const { role } = req.body;
        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role } }
        );
        res.send(result);
      }
    );

    // DELETE user
    app.delete("/users/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;
      const result = await usersCollection.deleteOne({ _id: new ObjectId(id) });
      res.send(result);
    });

    // =========================================================================================================All Aggregate Function here=====================>>
    // =========================================================================================================All Aggregate Function here=====================>>

    // Route: GET /user-stats
    app.get("/user-stats", verifyFBToken, verifyAdmin, async (req, res) => {
      try {
        const result = await usersCollection
          .aggregate([
            {
              $group: {
                _id: "$role",
                count: { $sum: 1 },
              },
            },
          ])
          .toArray();

        // Format the result
        const formatted = {
          user: 0,
          admin: 0,
          restaurant: 0,
          charity: 0,
        };

        result.forEach((r) => {
          formatted[r._id] = r.count;
        });

        res.send(formatted);
      } catch (error) {
        console.error("Failed to fetch user stats:", error);
        res.status(500).send({ message: "Server error", error });
      }
    });

    // GET /charity-request-stats
    app.get(
      "/charity-request-stats",
      verifyFBToken,
      verifyAdmin,
      async (req, res) => {
        try {
          const pending = await charityRequestCollection.countDocuments({
            status: "pending",
          });
          const Approved = await charityRequestCollection.countDocuments({
            status: "Approved",
          });
          const rejected = await charityRequestCollection.countDocuments({
            status: "Rejected",
          });

          res.send({
            pending,
            Approved,
            rejected,
            total: pending + Approved + rejected,
          });
        } catch (err) {
          res.status(500).send({ error: "Something went wrong." });
        }
      }
    );

    // Get All Donation Status
    app.get("/donation-stats", verifyFBToken, verifyAdmin, async (req, res) => {
      try {
        const pending = await donationCollection.countDocuments({
          status: "pending",
        });
        const verified = await donationCollection.countDocuments({
          status: "Verified",
        });
        const pickedUp = await donationCollection.countDocuments({
          status: "Picked Up",
        });
        const rejected = await donationCollection.countDocuments({
          status: "Rejected",
        });
        const Requested = await donationCollection.countDocuments({
          status: "Requested",
        });
        const Accepted = await donationCollection.countDocuments({
          status: "Accepted",
        });

        const total =
          pending + verified + pickedUp + rejected + Requested + Accepted;

        res.send({
          total,
          pending,
          verified,
          pickedUp,
          rejected,
          Requested,
          Accepted,
        });
      } catch (err) {
        res.status(500).send({ error: "Something went wrong" });
      }
    });

    // Get request status summary for a restaurant
    app.get("/restaurant/request-stats",verifyFBToken, verifyRestaurent, async (req, res) => {
      const email = req.query.email;
      if (!email) {
        return res
          .status(400)
          .send({ message: "Restaurant email is required" });
      }

      try {
        const pipeline = [
          { $match: { restaurantEmail: email } },
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
            },
          },
        ];

        const result = await donationRequestsCollection
          .aggregate(pipeline)
          .toArray();

        // Initialize stats object
        const stats = {
          total: 0,
          pending: 0,
          Accepted: 0,
          Rejected: 0,
          "Picked Up": 0,
        };

        result.forEach((item) => {
          stats[item._id] = item.count;
          stats.total += item.count;
        });

        res.send(stats);
      } catch (error) {
        console.error("Error getting stats:", error);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // =========================================================================================================All Aggregate Function here=====================>>
    // =========================================================================================================All Aggregate Function here=====================>>

    // ========================================================================================================user mange end======================

    // POST: Add a new donation
    app.post("/donations", verifyFBToken, async (req, res) => {
      try {
        const donation = req.body;
        donation.status = "pending"; // Ensure default status
        donation.createdAt = new Date(); // Optional timestamp
        const result = await donationCollection.insertOne(donation);
        res.send(result);
      } catch (error) {
        console.error("Error adding donation:", error.message);
        res.status(500).send({ error: "Failed to add donation" });
      }
    });

    // // GET: Get all requests for a specific restaurant===================================>> un used
    app.get("/restaurant/requests", async (req, res) => {
      const email = req.query.email;

      if (!email) {
        return res
          .status(400)
          .send({ message: "Restaurant email is required" });
      }

      const requests = await charityRequestCollection
        .find({ restaurantEmail: email })
        .toArray();

      res.send(requests);
    });

    app.get("/latestRequest", async (req, res) => {
      const { limit, sort, order } = req.query;

      try {
        const requests = await donationRequestsCollection
          .find({})
          .sort({ [sort]: order === "desc" ? -1 : 1 })
          .limit(parseInt(limit) || 10)
          .toArray();

        res.send(requests);
      } catch (error) {
        console.error("Error fetching donation requests:", error);
        res.status(500).send({ message: "Failed to fetch donation requests" });
      }
    });

    // Add this to your server routes (before the run().catch() line)
    app.get("/latesFeatured", async (req, res) => {
      try {
        const { limit = 4, sort = "createdAt", order = "desc" } = req.query;

        const featuredDonations = await donationCollection
          .find({ isFeatured: true }) // Only fetch featured donations
          .sort({ [sort]: order === "desc" ? -1 : 1 })
          .limit(parseInt(limit))
          .toArray();

        res.send(featuredDonations);
      } catch (error) {
        console.error("Error fetching featured donations:", error);
        res.status(500).send({ message: "Failed to fetch featured donations" });
      }
    });

    // // PATCH: Update request status and reject others if accepted
    // app.patch("/requests/:id", async (req, res) => {
    //   const id = req.params.id;
    //   const { status, donationId } = req.body;

    //   if (!status || !donationId) {
    //     return res
    //       .status(400)
    //       .send({ message: "Status and Donation ID required" });
    //   }

    //   const objectId = new ObjectId(id);

    //   // Update current request
    //   const updateRes = await charityRequestCollection.updateOne(
    //     { _id: objectId },
    //     { $set: { status } }
    //   );

    //   // If accepted, reject all other requests for same donation
    //   if (status === "Accepted") {
    //     await charityRequestCollection.updateMany(
    //       {
    //         donationId: donationId,
    //         _id: { $ne: objectId }, // Exclude this request
    //       },
    //       {
    //         $set: { status: "Rejected" },
    //       }
    //     );
    //   }

    //   res.send(updateRes);
    // });

    // Restaurent Owner  get His own post
    // GET /donations?email=...&status=...

    app.get("/donations", verifyFBToken, async (req, res) => {
      const { email, status, isFeatured } = req.query;

      const query = {};
      if (isFeatured === "true") {
        query.isFeatured = true;
      }
      if (email) {
        query.restaurantEmail = email;
      }
      if (status) {
        // Check if status is an array (multiple values passed)
        if (Array.isArray(status)) {
          query.status = { $in: status };
        } else {
          query.status = status;
        }
      }

      try {
        const result = await donationCollection.find(query).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Server Error", error });
      }
    });

    // DELETE: Delete a donation
    app.delete("/donations/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;
      const result = await donationCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });

    // PUT: Update a donation
    app.put("/donations/:id", verifyFBToken, async (req, res) => {
      try {
        const id = req.params.id;
        const donationData = req.body;

        const result = await donationCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: donationData }
        );

        if (result.modifiedCount === 0) {
          return res.status(200).send({
            message: "No changes made or document not found.",
            matchedCount: result.matchedCount,
            modifiedCount: result.modifiedCount,
          });
        }

        res.send(result);
      } catch (error) {
        console.error("Error updating donation:", error);
        res.status(500).send({ message: "Failed to update donation" });
      }
    });

    // GET: Get single donation by ID
    app.get("/donations/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const result = await donationCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!result) {
          return res.status(404).send({ message: "Donation not found" });
        }

        res.send(result);
      } catch (error) {
        console.error("Error fetching donation:", error);
        res.status(500).send({ message: "Failed to get donation" });
      }
    });

    app.patch(
      "/donations/mark-picked-up/:id",
      verifyFBToken,
      async (req, res) => {
        const id = req.params.id;
        const { status, receiverCharity } = req.body;

        try {
          // 1. Update donation status and receiverCharity
          const updateResult = await donationCollection.updateOne(
            { _id: new ObjectId(id) },
            {
              $set: {
                status: status || "Picked Up",
                receiverCharity: receiverCharity,
              },
            }
          );

          if (updateResult.modifiedCount === 0) {
            return res
              .status(404)
              .send({ message: "Donation not found or already updated" });
          }

          // 2. Update status of donationRequest instead of deleting
          await donationRequestsCollection.updateMany(
            { donationId: id },
            { $set: { status: "Picked Up" } }
          );

          res.send({
            message: "Donation marked as Picked Up",
            updateResult,
          });
        } catch (error) {
          console.error("Pickup error:", error);
          res.status(500).send({ message: "Pickup failed" });
        }
      }
    );

    // ===================================================================================================================Admin Role Start

    // PATCH: Verify donation
    app.patch("/donations/verify/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;
      const result = await donationCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: "Verified" } }
      );
      res.send(result);
    });

    // PATCH: Reject donation
    app.patch("/donations/reject/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;
      const result = await donationCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: "Rejected" } }
      );
      res.send(result);
    });

    // PATCH: Toggle feature status
    app.patch("/donations/feature/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;

      try {
        const donation = await donationCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!donation) {
          return res.status(404).send({ message: "Donation not found" });
        }

        const newStatus = !donation.isFeatured;

        const result = await donationCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { isFeatured: newStatus } }
        );

        res.send({ success: true, newStatus });
      } catch (error) {
        console.error("Error toggling feature:", error);
        res.status(500).send({ message: "Internal Server Error" });
      }
    });

    // ===================================================================================================================Admin Role end

    //==============================================================================Deepseek code============================================>>
    // GET: Check if a charity has already requested a donation
    // Server-side endpoint to check if user has already requested
    app.get(
      "/donationRequests/check/:donationId/:email",
      verifyFBToken,
      async (req, res) => {
        try {
          const { donationId, email } = req.params;

          const existingRequest = await donationRequestsCollection.findOne({
            donationId,
            charityEmail: email,
          });

          res.send({ hasRequested: !!existingRequest });
        } catch (error) {
          console.error("Error checking donation request:", error);
          res.status(500).send({ message: "Failed to check request status" });
        }
      }
    );

    // POST: Create a donation request
    app.post("/donationRequests", verifyFBToken, async (req, res) => {
      try {
        const requestData = req.body;
        requestData.createdAt = new Date();
        requestData.updatedAt = new Date();
        requestData.status = "pending"; // Add default status

        // Check if donation exists
        const donation = await donationCollection.findOne({
          _id: new ObjectId(requestData.donationId),
        });

        if (!donation) {
          return res.status(404).send({ message: "Donation not found" });
        }

        // Check if this charity has already requested this donation
        const existingRequestFromSameCharity =
          await donationRequestsCollection.findOne({
            donationId: requestData.donationId,
            charityEmail: requestData.charityEmail,
          });

        if (existingRequestFromSameCharity) {
          return res.status(400).send({
            message: "Your organization has already requested this donation",
          });
        }

        // Insert the new request
        const result = await donationRequestsCollection.insertOne(requestData);

        // Update donation status to Requested (only if it's still Verified)
        await donationCollection.updateOne(
          {
            _id: new ObjectId(requestData.donationId),
            status: "Verified", // Only update if still Verified
          },
          { $set: { status: "Requested" } }
        );

        res.send({
          success: true,
          insertedId: result.insertedId,
          message: "Donation request submitted successfully",
        });
      } catch (error) {
        console.error("Error creating donation request:", error);
        res.status(500).send({
          success: false,
          message: "Failed to create donation request",
        });
      }
    });

    // FIXED GET: Get all or filtered donation requests
    // app.get("/donationRequests", async (req, res) => {
    //   const email = req.query.email;

    //   const query = {};
    //   if (email) {
    //     query.charityEmail = email;
    //   }

    //   try {
    //     const result = await donationRequestsCollection
    //       .find(query)
    //       .sort({ createdAt: -1 })
    //       .toArray();
    //     res.send(result);
    //   } catch (error) {
    //     console.error("Error fetching donation requests:", error);
    //     res.status(500).send({ message: "Failed to fetch requests" });
    //   }
    // });
    app.get("/donationRequests", async (req, res) => {
      const { email, status } = req.query;

      const query = {};
      if (email) {
        query.charityEmail = email;
      }
      if (status) {
        query.status = status;
      }

      try {
        const result = await donationRequestsCollection
          .find(query)
          .sort({ createdAt: -1 })
          .toArray();
        res.send(result);
      } catch (error) {
        console.error("Error fetching donation requests:", error);
        res.status(500).send({ message: "Failed to fetch requests" });
      }
    });

    // GET: Get all donation requests made to this restaurant
    app.get(
      "/restaurant/donation-requests",
      verifyFBToken,
      async (req, res) => {
        const email = req.query.email;

        if (!email) {
          return res
            .status(400)
            .send({ message: "Restaurant email is required" });
        }

        try {
          const requests = await donationRequestsCollection
            .find({ restaurantEmail: email })
            .sort({ createdAt: -1 })
            .toArray();

          res.send(requests);
        } catch (error) {
          console.error("Error fetching donation requests:", error);
          res
            .status(500)
            .send({ message: "Failed to fetch donation requests" });
        }
      }
    );

    // DELETE donation request
    app.delete("/donationRequests/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;
      const result = await donationRequestsCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });

    //===================================resturant code====================
    //===================================resturant code====================

    // PATCH: Accept or Reject donation request
    // app.patch("/requests/:id", async (req, res) => {
    //   const id = req.params.id;
    //   const { status, donationId } = req.body;

    //   if (!status || !donationId) {
    //     return res
    //       .status(400)
    //       .send({ message: "Status and Donation ID required" });
    //   }

    //   const objectId = new ObjectId(id);

    //   try {
    //     if (status === "Accepted") {
    //       // 1. Accept selected request
    //       const acceptResult = await donationRequestsCollection.updateOne(
    //         { _id: objectId },
    //         { $set: { status: "Accepted", updatedAt: new Date() } }
    //       );

    //       // 2. Reject other requests of same donation
    //       await donationRequestsCollection.updateMany(
    //         {
    //           donationId: donationId, // ✅ this is a string, no need ObjectId()
    //           _id: { $ne: objectId },
    //         },
    //         {
    //           $set: { status: "Rejected", updatedAt: new Date() },
    //         }
    //       );

    //       // 3. Optionally update donation's status
    //       await donationCollection.updateOne(
    //         { _id: new ObjectId(donationId) },
    //         { $set: { status: "Accepted" } }
    //       );

    //       return res.send({
    //         success: true,
    //         message: "Request accepted and others rejected.",
    //         acceptResult,
    //       });
    //     } else if (status === "Rejected") {
    //       // Delete the rejected request
    //       const deleteResult = await donationRequestsCollection.deleteOne({
    //         _id: objectId,
    //       });

    //       return res.send({
    //         success: true,
    //         message: "Request rejected and deleted.",
    //         deleteResult,
    //       });
    //     } else {
    //       return res.status(400).send({ message: "Invalid status value" });
    //     }
    //   } catch (error) {
    //     console.error("Error processing request:", error);
    //     res.status(500).send({ message: "Internal Server Error" });
    //   }
    // });

    // PATCH: Accept or Reject donation request
    app.patch("/requests/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;
      const { status, donationId } = req.body;

      if (!status || !donationId) {
        return res
          .status(400)
          .send({ message: "Status and Donation ID required" });
      }

      const objectId = new ObjectId(id);

      try {
        if (status === "Accepted") {
          // 1. Accept selected request
          const acceptResult = await donationRequestsCollection.updateOne(
            { _id: objectId },
            { $set: { status: "Accepted", updatedAt: new Date() } }
          );

          // 2. Reject other requests of same donation
          await donationRequestsCollection.updateMany(
            {
              donationId: donationId,
              _id: { $ne: objectId },
            },
            {
              $set: { status: "Rejected", updatedAt: new Date() },
            }
          );

          // 3. Update donation status (optional)
          await donationCollection.updateOne(
            { _id: new ObjectId(donationId) },
            { $set: { status: "Accepted" } }
          );

          return res.send({
            success: true,
            message: "Request accepted and others rejected.",
            acceptResult,
          });
        }

        // ✅ Updated Rejection Logic
        else if (status === "Rejected") {
          const rejectResult = await donationRequestsCollection.updateOne(
            { _id: objectId },
            { $set: { status: "Rejected", updatedAt: new Date() } }
          );

          return res.send({
            success: true,
            message: "Request rejected (but kept in DB).",
            rejectResult,
          });
        } else {
          return res.status(400).send({ message: "Invalid status value" });
        }
      } catch (error) {
        console.error("Error processing request:", error);
        res.status(500).send({ message: "Internal Server Error" });
      }
    });

    //===================================resturant code====================
    //===================================resturant code====================

    // ===========================================================================================================favorite related code start ======================>>
    // ===========================================================================================================favorite related code start ======================>>

    app.post("/favorites", async (req, res) => {
      try {
        const { donationId, userEmail } = req.body;

        const objectDonationId = new ObjectId(donationId);

        // Check if the donation is already in favorites
        const existingFavorite = await favoritesCollection.findOne({
          donationId: objectDonationId,
          userEmail,
        });

        if (existingFavorite) {
          return res
            .status(400)
            .send({ message: "Donation already in favorites" });
        }

        const result = await favoritesCollection.insertOne({
          donationId: objectDonationId,
          userEmail,
          createdAt: new Date(),
        });

        res.send(result);
      } catch (error) {
        console.error("Error adding to favorites:", error);
        res.status(500).send({ message: "Failed to add to favorites" });
      }
    });

    // DELETE: Remove a donation from favorites
    app.delete("/favorites/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const { userEmail } = req.body;

        const result = await favoritesCollection.deleteOne({
          _id: new ObjectId(id),
          userEmail,
        });

        if (result.deletedCount === 0) {
          return res.status(404).send({ message: "Favorite not found" });
        }

        res.send({ message: "Favorite removed successfully" });
      } catch (error) {
        console.error("Error removing from favorites:", error);
        res.status(500).send({ message: "Failed to remove from favorites" });
      }
    });

    // GET: All favorites with donation details for a specific use
    app.get("/favorites", async (req, res) => {
      try {
        const { userEmail } = req.query;

        if (!userEmail) {
          return res.status(400).send({ message: "User email is required" });
        }

        const favorites = await favoritesCollection
          .aggregate([
            { $match: { userEmail } },
            {
              $lookup: {
                from: "donations",
                localField: "donationId",
                foreignField: "_id",
                as: "donationDetails",
              },
            },
            { $unwind: "$donationDetails" },
            {
              $project: {
                _id: 1,
                donationId: 1,
                userEmail: 1,
                createdAt: 1,
                title: "$donationDetails.title",
                image: "$donationDetails.image",
                status: "$donationDetails.status",
                quantity: "$donationDetails.quantity",
                restaurantName: "$donationDetails.restaurantName",
                location: "$donationDetails.location",
                foodType: "$donationDetails.foodType",
                pickupDate: "$donationDetails.pickupDate",
                pickupTime: "$donationDetails.pickupTime",
              },
            },
          ])
          .toArray();

        res.send(favorites);
      } catch (error) {
        console.error("Error fetching favorites:", error);
        res.status(500).send({ message: "Failed to fetch favorites" });
      }
    });

    // ===========================================================================================================favorite related code End ========================>>
    // ===========================================================================================================favorite related code End ========================>>

    // ===========================================================================================================User Review related code start ========================>>
    // ===========================================================================================================User Review related code start ========================>>

    // post a review

    app.post("/reviews", async (req, res) => {
      try {
        const reviewData = req.body;
        reviewData.createdAt = new Date();

        // Convert donationId to ObjectId
        reviewData.donationId = new ObjectId(reviewData.donationId);

        // Check if donation exists
        const donationExists = await donationCollection.findOne({
          _id: reviewData.donationId,
        });

        if (!donationExists) {
          return res.status(404).send({ message: "Donation not found" });
        }

        // Check if user has already reviewed this donation
        const existingReview = await reviewsCollection.findOne({
          donationId: reviewData.donationId,
          reviewerEmail: reviewData.reviewerEmail,
        });

        if (existingReview) {
          return res
            .status(400)
            .send({ message: "You have already reviewed this donation" });
        }

        // Validate rating
        if (reviewData.rating < 1 || reviewData.rating > 5) {
          return res
            .status(400)
            .send({ message: "Rating must be between 1 and 5" });
        }

        const result = await reviewsCollection.insertOne(reviewData);
        res.send(result);
      } catch (error) {
        console.error("Error creating review:", error);
        res.status(500).send({ message: "Failed to create review" });
      }
    });

    // GET: Get reviews for a donation (update this endpoint)
    app.get("/reviews/:donationId", async (req, res) => {
      try {
        const donationId = req.params.donationId;

        // Convert to ObjectId for proper querying
        const objectId = new ObjectId(donationId);

        const reviews = await reviewsCollection
          .aggregate([
            {
              $match: { donationId: objectId },
            },
            {
              $lookup: {
                from: "donations",
                localField: "donationId",
                foreignField: "_id",
                as: "donation",
              },
            },
            {
              $unwind: "$donation",
            },
            {
              $project: {
                _id: 1,
                reviewer: 1,
                description: 1,
                rating: 1,
                createdAt: 1,
                donationTitle: "$donation.title",
                restaurantName: "$donation.restaurantName",
              },
            },
            {
              $sort: { createdAt: -1 },
            },
          ])
          .toArray();

        res.send(reviews);
      } catch (error) {
        console.error("Error fetching reviews:", error);
        res.status(500).send({ message: "Failed to fetch reviews" });
      }
    });

    // GET: Get all reviews by a specific user with donation details
    app.get("/user-reviews", async (req, res) => {
      try {
        const { userEmail } = req.query;

        if (!userEmail) {
          return res.status(400).send({ message: "User email is required" });
        }

        const reviews = await reviewsCollection
          .aggregate([
            { $match: { reviewerEmail: userEmail } },
            {
              $lookup: {
                from: "donations",
                localField: "donationId",
                foreignField: "_id",
                as: "donationDetails",
              },
            },
            { $unwind: "$donationDetails" },
            {
              $project: {
                _id: 1,
                donationId: 1,
                reviewer: 1,
                reviewerEmail: 1,
                description: 1,
                rating: 1,
                createdAt: 1,
                donationTitle: "$donationDetails.title",
                restaurantName: "$donationDetails.restaurantName",
                donationImage: "$donationDetails.image",
              },
            },
            { $sort: { createdAt: -1 } },
          ])
          .toArray();

        res.send(reviews);
      } catch (error) {
        console.error("Error fetching user reviews:", error);
        res.status(500).send({ message: "Failed to fetch user reviews" });
      }
    });

    // DELETE: Delete a review
    app.delete("/reviews/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const { userEmail } = req.body;

        const result = await reviewsCollection.deleteOne({
          _id: new ObjectId(id),
          reviewerEmail: userEmail,
        });

        if (result.deletedCount === 0) {
          return res
            .status(404)
            .send({ message: "Review not found or unauthorized" });
        }

        res.send({ message: "Review deleted successfully" });
      } catch (error) {
        console.error("Error deleting review:", error);
        res.status(500).send({ message: "Failed to delete review" });
      }
    });

    // ===========================================================================================================User Review related code End ==========================>>
    // ===========================================================================================================User Review related code End ==========================>>

    // ===========================================================================================================Payment Related Code Start=============================>>
    // ===========================================================================================================Payment Related Code Start=============================>>

    // ===========================================================================================================Payment Related Code end===============================>>

    // POST: Create a payment intent
    // create payment
    app.post("/create-payment-intent", verifyFBToken, async (req, res) => {
      try {
        const amountInCents = req.body.amountInCents;

        console.log("Amount received from client:", amountInCents); // ✅ Debug log

        if (!amountInCents || typeof amountInCents !== "number") {
          return res.status(400).json({ error: "Invalid amount" });
        }

        const paymentIntent = await stripe.paymentIntents.create({
          amount: amountInCents,
          currency: "usd",
          payment_method_types: ["card"],
        });

        res.json({ clientSecret: paymentIntent.client_secret });
      } catch (err) {
        console.error("Stripe error:", err.message); // ✅ Error logging
        res.status(500).json({ error: err.message });
      }
    });

    // POST: Create a charity request
    app.post("/charity-requests", verifyFBToken, async (req, res) => {
      try {
        const requestData = req.body;
        requestData.createdAt = new Date();
        requestData.status = "pending";
        const result = await charityRequestCollection.insertOne(requestData);
        res.send(result);
      } catch (error) {
        console.error("Error creating charity request:", error);
        res.status(500).send({ message: "Failed to create charity request" });
      }
    });

    app.get(
      "/charity-requests",
      verifyFBToken,
      verifyAdmin,
      async (req, res) => {
        try {
          const requests = await charityRequestCollection.find({}).toArray();
          res.send(requests);
        } catch (error) {
          console.error("Error fetching charity requests:", error);
          res.status(500).send({ message: "Failed to fetch charity requests" });
        }
      }
    );

    // GET: Get charity requests by user email (from URL param)
    app.get("/charity-requests/:email", verifyFBToken, async (req, res) => {
      try {
        const email = req.params.email; // ✅ use params, not query

        if (!email) {
          return res
            .status(400)
            .send({ message: "Email parameter is required" });
        }

        const requests = await charityRequestCollection
          .find({ userEmail: email }) // ✅ match userEmail field
          .toArray();

        res.send(requests);
      } catch (error) {
        console.error("Error fetching charity requests by email:", error);
        res
          .status(500)
          .send({ message: "Failed to fetch charity requests by email" });
      }
    });

    // PATCH: Update charity request status
    app.patch("/charity-requests/:id", verifyFBToken, async (req, res) => {
      const id = req.params.id;
      const { status } = req.body;
      console.log(status);

      try {
        const result = await charityRequestCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { status } }
        );
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update status" });
      }
    });

    // Add this to your server routes (before the run().catch() line)

    // POST: Save payment information
    app.post("/save-payment", verifyFBToken, async (req, res) => {
      try {
        const paymentData = req.body;

        const result = await paymentsCollection.insertOne(paymentData);

        res.send({
          success: true,
          paymentId: result.insertedId,
        });
      } catch (error) {
        console.error("Error saving payment:", error);
        res
          .status(500)
          .send({ success: false, message: "Failed to save payment" });
      }
    });

    app.get("/payments/:email", verifyFBToken, async (req, res) => {
      const email = req.params.email;
      try {
        const payments = await paymentsCollection
          .find({ email })
          .sort({ paymentDate: -1 }) // Latest first
          .toArray();
        res.send(payments);
      } catch (error) {
        console.error("Failed to fetch payments:", error);
        res.status(500).send({ message: "Failed to fetch payment history" });
      }
    });

    //==============================================================================Deepseek code============================================>>

    // console.log(
    //   "Pinged your deployment. You successfully connected to MongoDB!"
    // );

    // You can add your routes and database logic here
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close(); // Commented out to keep the connection alive for the server
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("FoodCycle Server is running!");
});

app.listen(port, () => {
  // console.log(`FoodCycle Server is listening on port ${port}`);
});
