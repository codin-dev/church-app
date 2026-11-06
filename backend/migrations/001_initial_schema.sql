-- Users table
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  member_id INTEGER,
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_member_id ON users(member_id);

-- Roles table
CREATE TABLE roles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Permissions table
CREATE TABLE permissions (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  description TEXT,
  resource VARCHAR(100) NOT NULL,
  action VARCHAR(50) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_permissions_resource ON permissions(resource);

-- User roles junction table
CREATE TABLE user_roles (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  assigned_by INTEGER REFERENCES users(id),
  PRIMARY KEY (user_id, role_id)
);

-- Role permissions junction table
CREATE TABLE role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- Families table
CREATE TABLE families (
  id SERIAL PRIMARY KEY,
  family_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Members table (optimized)
CREATE TABLE members (
  id SERIAL PRIMARY KEY,
  deleted BOOLEAN DEFAULT false NOT NULL,
  notes TEXT,
  is_registered_member BOOLEAN DEFAULT false NOT NULL,
  first_name VARCHAR(255) NOT NULL,
  last_name VARCHAR(255) NOT NULL,
  full_name VARCHAR(511) NOT NULL,
  birth_date DATE NOT NULL,
  gender CHAR(1) NOT NULL CHECK (gender IN ('M', 'F')),
  marital_status CHAR(1) DEFAULT 'S' NOT NULL CHECK (marital_status IN ('S', 'M', 'W', 'D')),
  family_id INTEGER REFERENCES families(id) ON DELETE SET NULL,
  spouse_name VARCHAR(255),
  spouse_religion VARCHAR(255),
  email VARCHAR(255),
  phone_number VARCHAR(50),
  baptised_by VARCHAR(255),
  baptism_church VARCHAR(255),
  baptism_date TEXT,
  member_since DATE,
  member_method CHAR(1) CHECK (member_method IN ('B', 'T')),
  address_city VARCHAR(255),
  address_street VARCHAR(255),
  address_street_no VARCHAR(50),
  address_block_no VARCHAR(50),
  address_stairway VARCHAR(50),
  address_floor INTEGER,
  address_appartment_no INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id)
);

CREATE INDEX idx_members_family_id ON members(family_id);
CREATE INDEX idx_members_deleted ON members(deleted);
CREATE INDEX idx_members_is_registered ON members(is_registered_member);
CREATE INDEX idx_members_full_name ON members(full_name);
CREATE INDEX idx_members_email ON members(email);
CREATE INDEX idx_members_birth_date ON members(birth_date);

-- Add foreign key from users to members
ALTER TABLE users ADD CONSTRAINT fk_users_member
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;
