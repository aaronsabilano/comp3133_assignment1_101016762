// server.js

require("dotenv").config();

const express = require("express");
const cors = require("cors");

const { ApolloServer } = require("@apollo/server");
const { expressMiddleware } = require("@apollo/server/express4");

const {
  ApolloServerPluginLandingPageLocalDefault,
} = require("@apollo/server/plugin/landingPage/default");

const { GraphQLError } = require("graphql");

const connectDB = require("./src/config/db");

// Mongoose Models
const User = require("./src/models/User");
const Employee = require("./src/models/Employee");

// Small helper validators
function requireField(value, message) {
  if (value === undefined || value === null || String(value).trim() === "") {
    throw new GraphQLError(message, {
      extensions: { code: "BAD_USER_INPUT" },
    });
  }
}

function isValidEmail(email) {
  return /^\S+@\S+\.\S+$/.test(email);
}

async function startServer() {
  const app = express();
  app.use(cors());

  //  Connect to MongoDB first
  await connectDB();

  // GraphQL Schema (TypeDefs)
  const typeDefs = `#graphql

    type User {
      _id: ID!
      username: String!
      email: String!
      created_at: String
      updated_at: String
    }

    type Employee {
      eid: ID!
      first_name: String!
      last_name: String!
      email: String!
      gender: String
      designation: String!
      salary: Float!
      date_of_joining: String!
      department: String!
      employee_photo: String
      created_at: String
      updated_at: String
    }

    input SignupInput {
      username: String!
      email: String!
      password: String!
    }

    type SignupResponse {
      message: String!
      user: User
    }

    input LoginInput {
      username_or_email: String!
      password: String!
    }

    type LoginResponse {
      message: String!
      user: User
    }

    input AddEmployeeInput {
      first_name: String!
      last_name: String!
      email: String!
      gender: String
      designation: String!
      salary: Float!
      date_of_joining: String!
      department: String!
      employee_photo: String
    }

    input UpdateEmployeeInput {
      first_name: String
      last_name: String
      email: String
      gender: String
      designation: String
      salary: Float
      date_of_joining: String
      department: String
      employee_photo: String
    }

    type Query {
      health: String!

      # 2) Login
      login(input: LoginInput!): LoginResponse!

      # 3) Get all employees
      getAllEmployees: [Employee!]!

      # 5) Search employee by eid
      searchEmployeeByEid(eid: ID!): Employee

      # 8) Search by designation OR department
      searchEmployeesByDesignationOrDepartment(
        designation: String
        department: String
      ): [Employee!]!
    }

    type Mutation {
      # 1) Signup
      signup(input: SignupInput!): SignupResponse!

      # 4) Add new employee (employee_photo will store a Cloudinary URL later)
      addEmployee(input: AddEmployeeInput!): Employee!

      # 6) Update employee by eid
      updateEmployeeByEid(eid: ID!, input: UpdateEmployeeInput!): Employee!

      # 7) Delete employee by eid
      deleteEmployeeByEid(eid: ID!): Employee!
    }
  `;


  // GraphQL Resolvers
  const resolvers = {
    Employee: {
      eid: (parent) => parent._id.toString(),
      // format dates as ISO strings
      date_of_joining: (parent) =>
        parent.date_of_joining ? new Date(parent.date_of_joining).toISOString() : "",
      created_at: (parent) =>
        parent.created_at ? new Date(parent.created_at).toISOString() : "",
      updated_at: (parent) =>
        parent.updated_at ? new Date(parent.updated_at).toISOString() : "",
    },

    User: {
      created_at: (parent) =>
        parent.created_at ? new Date(parent.created_at).toISOString() : "",
      updated_at: (parent) =>
        parent.updated_at ? new Date(parent.updated_at).toISOString() : "",
    },

    Query: {
      health: () => "Server is running 🚀",

      // 2) Login (username OR email + password)
      login: async (_, { input }) => {
        const { username_or_email, password } = input;

        requireField(username_or_email, "username_or_email is required");
        requireField(password, "password is required");

        const user = await User.findOne({
          $or: [{ username: username_or_email }, { email: username_or_email }],
        });

        if (!user) {
          throw new GraphQLError("Invalid credentials (user not found)", {
            extensions: { code: "UNAUTHENTICATED" },
          });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
          throw new GraphQLError("Invalid credentials (wrong password)", {
            extensions: { code: "UNAUTHENTICATED" },
          });
        }

        return {
          message: "Login successful",
          user,
        };
      },

      // 3) Get all employees
      getAllEmployees: async () => {
        const employees = await Employee.find().sort({ created_at: -1 });
        return employees;
      },

      // 5) Search by eid
      searchEmployeeByEid: async (_, { eid }) => {
        requireField(eid, "eid is required");

        const employee = await Employee.findById(eid);
        if (!employee) {
          throw new GraphQLError("Employee not found", {
            extensions: { code: "NOT_FOUND" },
          });
        }

        return employee;
      },

      // 8) Search by designation OR department
      searchEmployeesByDesignationOrDepartment: async (_, { designation, department }) => {
        if (!designation && !department) {
          throw new GraphQLError("Provide designation or department", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        const filter = {};
        if (designation) filter.designation = designation;
        if (department) filter.department = department;

        const employees = await Employee.find(filter).sort({ created_at: -1 });
        return employees;
      },
    },

    Mutation: {
      // 1) Signup
      signup: async (_, { input }) => {
        const { username, email, password } = input;

        requireField(username, "username is required");
        requireField(email, "email is required");
        requireField(password, "password is required");

        if (!isValidEmail(email)) {
          throw new GraphQLError("Invalid email format", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        // username unique + email unique
        const existingUser = await User.findOne({
          $or: [{ username }, { email }],
        });

        if (existingUser) {
          throw new GraphQLError("Username or email already exists", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        const user = await User.create({ username, email, password });

        return {
          message: "Signup successful",
          user,
        };
      },

      // 4) Add new employee
      addEmployee: async (_, { input }) => {
        const {
          first_name,
          last_name,
          email,
          gender,
          designation,
          salary,
          date_of_joining,
          department,
          employee_photo,
        } = input;

        // Required fields
        requireField(first_name, "first_name is required");
        requireField(last_name, "last_name is required");
        requireField(email, "email is required");
        requireField(designation, "designation is required");
        requireField(salary, "salary is required");
        requireField(date_of_joining, "date_of_joining is required");
        requireField(department, "department is required");

        if (!isValidEmail(email)) {
          throw new GraphQLError("Invalid email format", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        // salary >= 1000 (assignment constraint)
        if (Number(salary) < 1000) {
          throw new GraphQLError("Salary must be >= 1000", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        // gender must be Male/Female/Other if provided
        const allowedGenders = ["Male", "Female", "Other"];
        if (gender && !allowedGenders.includes(gender)) {
          throw new GraphQLError("Gender must be Male, Female, or Other", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        // email unique
        const existing = await Employee.findOne({ email });
        if (existing) {
          throw new GraphQLError("Employee email already exists", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        const employee = await Employee.create({
          first_name,
          last_name,
          email,
          gender: gender || "Other",
          designation,
          salary,
          date_of_joining: new Date(date_of_joining),
          department,
          employee_photo: employee_photo || "",
        });

        return employee;
      },

      // 6) Update employee by eid
      updateEmployeeByEid: async (_, { eid, input }) => {
        requireField(eid, "eid is required");

        if (input.email && !isValidEmail(input.email)) {
          throw new GraphQLError("Invalid email format", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        if (input.salary !== undefined && Number(input.salary) < 1000) {
          throw new GraphQLError("Salary must be >= 1000", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        if (input.gender) {
          const allowedGenders = ["Male", "Female", "Other"];
          if (!allowedGenders.includes(input.gender)) {
            throw new GraphQLError("Gender must be Male, Female, or Other", {
              extensions: { code: "BAD_USER_INPUT" },
            });
          }
        }

        // If they update date_of_joining, convert to Date
        const updateDoc = { ...input };
        if (updateDoc.date_of_joining) {
          updateDoc.date_of_joining = new Date(updateDoc.date_of_joining);
        }

        // If updating email, ensure uniqueness
        if (updateDoc.email) {
          const existing = await Employee.findOne({ email: updateDoc.email });
          if (existing && existing._id.toString() !== eid) {
            throw new GraphQLError("Employee email already exists", {
              extensions: { code: "BAD_USER_INPUT" },
            });
          }
        }

        const updated = await Employee.findByIdAndUpdate(eid, updateDoc, {
          new: true,
          runValidators: true,
        });

        if (!updated) {
          throw new GraphQLError("Employee not found", {
            extensions: { code: "NOT_FOUND" },
          });
        }

        return updated;
      },

      // 7) Delete employee by eid
      deleteEmployeeByEid: async (_, { eid }) => {
        requireField(eid, "eid is required");

        const deleted = await Employee.findByIdAndDelete(eid);

        if (!deleted) {
          throw new GraphQLError("Employee not found", {
            extensions: { code: "NOT_FOUND" },
          });
        }

        return deleted;
      },
    },
  };

  // Apollo Server Setup
  const server = new ApolloServer({
    typeDefs,
    resolvers,
    plugins: [ApolloServerPluginLandingPageLocalDefault({ embed: true })],
  });

  await server.start();

  app.use(
    "/graphql",
    express.json(),
    (req, res, next) => {
      if (req.body === undefined) req.body = {};
      next();
    },
    expressMiddleware(server)
  );

  const PORT = process.env.PORT || 4000;

  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}/graphql`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});