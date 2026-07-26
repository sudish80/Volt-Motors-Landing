<p align="center">
  <img src="assets/images/brand/VOLT APEX.png" alt="VOLT APEX" width="600"/>
</p>

<h1 align="center">VOLT MOTORS</h1>
<p align="center">
  <strong>Drive the Future Today</strong><br>
  A premium electric car dealership landing page with full-stack backend.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5"/>
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3"/>
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript"/>
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js"/>
  <img src="https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express"/>
  <img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite"/>
</p>

---

## Vehicle Fleet

<table>
  <tr>
    <td align="center">
      <img src="assets/images/cars/apex/APEX blue.jpg" alt="VOLT APEX" width="400"/><br>
      <strong>VOLT APEX</strong><br>
      <em>Flagship Sedan</em><br>
      $89,900 | 520mi | 2.4s 0-60
    </td>
    <td align="center">
      <img src="assets/images/cars/storm/STORM black.jpg" alt="VOLT STORM" width="400"/><br>
      <strong>VOLT STORM</strong><br>
      <em>Electric SUV</em><br>
      $74,500 | 480mi | 3.1s 0-60
    </td>
    <td align="center">
      <img src="assets/images/cars/halo/HALO black.jpg" alt="VOLT HALO" width="400"/><br>
      <strong>VOLT HALO</strong><br>
      <em>Grand Tourer</em><br>
      $129,900 | 460mi | 2.1s 0-60
    </td>
  </tr>
</table>

---

## Features

<p align="center">
  <img src="assets/images/lifestyle/Night Charge.jpg" alt="Night Charging" width="800"/>
</p>

| Feature | Description |
|---------|-------------|
| **3D Configurator** | Live pricing with color/trim options |
| **Test Drive Booking** | Schedule with dealership selection |
| **User Authentication** | Register/Login with JWT refresh tokens |
| **Blog/News Feed** | Admin-managed content system |
| **Live Chat Widget** | Real-time customer support |
| **Model Comparison** | Side-by-side vehicle specs |
| **Trade-in Estimator** | Instant vehicle valuation |
| **Finance Calculator** | Monthly payment breakdown |
| **Admin Dashboard** | Full CRUD + CSV export |
| **WebSocket Notifications** | Real-time updates |

---

## Architecture

<p align="center">
  <img src="assets/images/lifestyle/Endless Range.jpg" alt="VOLT on the road" width="800"/>
</p>

```
volt-motors-landing/
├── assets/
│   ├── images/
│   │   ├── cars/
│   │   │   ├── apex/          # APEX color variants
│   │   │   ├── halo/          # HALO color variants
│   │   │   └── storm/         # STORM color variants
│   │   ├── brand/             # Logo, cockpit
│   │   ├── lifestyle/         # Hero, gallery images
│   │   └── icons/             # Feature icons
│   ├── videos/                # Model showcase videos
│   └── docs/                  # Brochure PDF
├── index.html                 # Single-page application
├── server.js                  # Node.js + Express backend
├── package.json               # Dependencies
└── README.md
```

---

## Tech Stack

<table>
  <tr>
    <td><strong>Frontend</strong></td>
    <td>HTML5, CSS3 (Glassmorphism), Vanilla JS</td>
  </tr>
  <tr>
    <td><strong>Backend</strong></td>
    <td>Node.js, Express, sql.js (SQLite)</td>
  </tr>
  <tr>
    <td><strong>Auth</strong></td>
    <td>JWT (Access + Refresh Tokens), bcrypt</td>
  </tr>
  <tr>
    <td><strong>Real-time</strong></td>
    <td>WebSocket (ws)</td>
  </tr>
  <tr>
    <td><strong>Security</strong></td>
    <td>Helmet, CORS, Rate Limiting</td>
  </tr>
  <tr>
    <td><strong>Email</strong></td>
    <td>Nodemailer (configurable SMTP)</td>
  </tr>
</table>

---

## Quick Start

```bash
# Clone
git clone https://github.com/sudish80/Volt-Motors-Landing.git
cd Volt-Motors-Landing

# Install
npm install

# Start
npm start
```

Open **http://localhost:3000**

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check |
| `POST` | `/api/auth/register` | Register user |
| `POST` | `/api/auth/login` | Login |
| `POST` | `/api/auth/refresh` | Refresh token |
| `GET` | `/api/auth/me` | Current user |
| `POST` | `/api/book-test-drive` | Book test drive |
| `POST` | `/api/configure` | Save configuration |
| `GET` | `/api/configurations` | User configurations |
| `GET` | `/api/dealerships` | Find dealerships |
| `POST` | `/api/subscribe` | Newsletter signup |
| `POST` | `/api/contact` | Contact form |
| `GET` | `/api/blog` | Blog posts |
| `GET` | `/api/inventory` | Vehicle inventory |
| `POST` | `/api/reviews` | Submit review |
| `POST` | `/api/chat/message` | Chat widget |
| `GET` | `/api/admin/stats/dashboard` | Admin stats |
| `POST` | `/api/admin/media/upload` | File upload |
| `GET` | `/api/admin/export/:resource` | CSV export |

---

## Database Schema

The SQLite database includes 17 tables:

- `users` — User accounts with roles
- `test_drives` — Booking records
- `configurations` — Saved vehicle configs
- `dealerships` — Location data
- `inventory_vehicles` — Stock inventory
- `blog_posts` — CMS content
- `testimonials` — Customer quotes
- `reviews` — User reviews
- `contacts` — Inquiry messages
- `subscribers` — Newsletter list
- `payments` — Transaction records
- `analytics_events` — Usage tracking
- `audit_logs` — Security audit trail
- `chat_messages` — Live chat history
- `api_keys` — External API access
- `email_templates` — Mail templates
- `media` — Uploaded files

---

## Car Color Gallery

<table>
  <tr>
    <td align="center"><img src="assets/images/cars/apex/APEX blue.jpg" alt="APEX Blue" width="200"/><br>Blue</td>
    <td align="center"><img src="assets/images/cars/apex/APEX green.jpg" alt="APEX Green" width="200"/><br>Green</td>
    <td align="center"><img src="assets/images/cars/apex/APEX red.jpg" alt="APEX Red" width="200"/><br>Red</td>
    <td align="center"><img src="assets/images/cars/apex/APEX silver.jpg" alt="APEX Silver" width="200"/><br>Silver</td>
    <td align="center"><img src="assets/images/cars/apex/APEX white.jpg" alt="APEX White" width="200"/><br>White</td>
  </tr>
</table>

---

## Disclaimer

The images used in this project (vehicle photos, logos, and brand references) are for **demonstration and educational purposes only**. They feature cars from various manufacturers including BMW, Chevrolet, Mercedes-Benz, and others. All trademarks, logos, and vehicle designs remain the property of their respective owners. This is a fictional dealership concept and is not affiliated with or endorsed by any real automotive brand.

---

## License

Educational use. See repository for details.
