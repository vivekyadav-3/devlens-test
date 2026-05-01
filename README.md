### Database Utility Script

```javascript
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database(':memory:');

function getUser(id) {
  // Vulnerable to SQL Injection - Let's see if the AI catches it!
  const query = "SELECT * FROM users WHERE id = " + id;
  db.get(query, (err, row) => {
    console.log(row);
  });
}
