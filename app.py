import os
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, send_from_directory
import requests

app = Flask(__name__, template_folder='templates', static_folder='static')

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    try:
        # Fetch the RSS/Atom feed with timeout
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        # Parse XML
        root = ET.fromstring(response.content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', ns):
            title = entry.find('atom:title', ns)
            id_val = entry.find('atom:id', ns)
            updated = entry.find('atom:updated', ns)
            
            # Find alternate link or default link
            link_href = ""
            links = entry.findall('atom:link', ns)
            for link in links:
                rel = link.attrib.get('rel', 'alternate')
                if rel == 'alternate':
                    link_href = link.attrib.get('href', '')
                    break
            if not link_href and links:
                link_href = links[0].attrib.get('href', '')
                
            content = entry.find('atom:content', ns)
            content_html = content.text if content is not None else ""
            
            entries.append({
                "id": id_val.text if id_val is not None else "",
                "date": title.text if title is not None else "",
                "updated": updated.text if updated is not None else "",
                "link": link_href,
                "content": content_html.strip()
            })
            
        return jsonify({
            "status": "success",
            "count": len(entries),
            "data": entries
        })
        
    except requests.exceptions.RequestException as e:
        return jsonify({
            "status": "error",
            "message": f"Failed to fetch feed: {str(e)}"
        }), 502
    except ET.ParseError as e:
        return jsonify({
            "status": "error",
            "message": f"Failed to parse feed XML: {str(e)}"
        }), 500
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": f"Internal server error: {str(e)}"
        }), 500

if __name__ == '__main__':
    # Run Flask server locally on port 5001 to avoid common port conflicts
    app.run(host='127.0.0.1', port=5001, debug=True)
