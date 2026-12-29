SET NAMES utf8mb4;

CREATE TABLE cars (
  id INT AUTO_INCREMENT PRIMARY KEY,
  brand VARCHAR(60) NOT NULL,
  model VARCHAR(60) NOT NULL,
  year SMALLINT NOT NULL,
  mileage INT NOT NULL DEFAULT 0,
  state ENUM('neuf','tres_bon','bon','a_reparer') NOT NULL,
  offer ENUM('vente','location','les_deux') NOT NULL,
  status ENUM('disponible','reservee','louee','vendue','en_reparation') NOT NULL DEFAULT 'disponible',
  price_sale DECIMAL(12,2) NULL,
  price_day DECIMAL(10,2) NULL,
  photo VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE conversations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_name VARCHAR(80) NOT NULL,
  client_contact VARCHAR(120) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT NOT NULL,
  sender ENUM('client','papa') NOT NULL,
  body VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

INSERT INTO cars (brand, model, year, mileage, state, offer, price_sale, price_day) VALUES
  ('Toyota', 'Corolla', 2019, 62000, 'bon', 'les_deux', 12500, 35),
  ('Hyundai', 'Tucson', 2022, 28000, 'tres_bon', 'location', NULL, 55),
  ('Peugeot', '208', 2018, 80000, 'bon', 'vente', 8900, NULL);
