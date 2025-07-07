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
    const foodCollection = db.collection("foods");
    const paymentsCollection = db.collection("payments");
    const charityCollection = db.collection("charities");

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
