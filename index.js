require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion } = require("mongodb");

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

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
    await client.connect();

    const db = client.db("FoodCycle");
    const usersCollection = db.collection("users");
    const charityRequestCollection = db.collection("charityRequests");
    const donationCollection = db.collection("donations");
    const roleRequestsCollection = db.collection("roleRequests");
    const donationRequestsCollection = db.collection("donationRequests");
    const paymentsCollection = db.collection("payments");
    const favoritesCollection = db.collection("favorites");
    const reviewsCollection = db.collection("reviews");
    const reportsCollection = db.collection("reports"); // Optional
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

    // POST: Add a new donation
    app.post("/donations", async (req, res) => {
      try {
        const donation = req.body;
        donation.status = "Pending"; // Ensure default status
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

    // // PATCH: Update request status and reject others if accepted
    app.patch("/requests/:id", async (req, res) => {
      const id = req.params.id;
      const { status, donationId } = req.body;

      if (!status || !donationId) {
        return res
          .status(400)
          .send({ message: "Status and Donation ID required" });
      }

      const objectId = new ObjectId(id);

      // Update current request
      const updateRes = await charityRequestCollection.updateOne(
        { _id: objectId },
        { $set: { status } }
      );

      // If accepted, reject all other requests for same donation
      if (status === "Accepted") {
        await charityRequestCollection.updateMany(
          {
            donationId: donationId,
            _id: { $ne: objectId }, // Exclude this request
          },
          {
            $set: { status: "Rejected" },
          }
        );
      }

      res.send(updateRes);
    });

    // Restaurent Owner  get His own post
    // GET /donations?email=...&status=...
    app.get("/donations", async (req, res) => {
      const { email, status } = req.query;

      const query = {};
      if (email) {
        query.restaurantEmail = email;
      }
      if (status) {
        query.status = status;
      }

      try {
        const result = await donationCollection.find(query).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Server Error", error });
      }
    });

    // DELETE: Delete a donation
    app.delete("/donations/:id", async (req, res) => {
      const id = req.params.id;
      const result = await donationCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });

    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );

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
  console.log(`FoodCycle Server is listening on port ${port}`);
});
