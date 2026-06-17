import os
import re
import xml.etree.ElementTree as ET
import time
from flask import Flask, jsonify, render_template, request
import requests

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}
CACHE_DURATION_SECONDS = 300  # 5 minutes

def strip_html_tags(html_text):
    """
    Strips HTML tags to create a clean plain-text version.
    Converts links to text format: text (url)
    """
    if not html_text:
        return ""
    
    # Resolve relative URLs to absolute
    resolved = re.sub(r'href="/', 'href="https://docs.cloud.google.com/', html_text)
    
    # Replace links: <a href="url">text</a> -> text (url)
    # Ensure we don't break if there are attributes other than href
    text = re.sub(r'<a[^>]*href=["\']([^"\']*)["\'][^>]*>(.*?)</a>', r'\2 (\1)', resolved)
    
    # Replace list items with bullet points
    text = re.sub(r'<li>', '• ', text)
    text = re.sub(r'</li>', '\n', text)
    
    # Replace block level tags with newlines
    text = re.sub(r'</?(p|div|h3|h4|h5|h6|ul|ol|pre|code)>', '\n', text)
    
    # Remove any remaining HTML tags
    text = re.sub(r'<[^>]+>', '', text)
    
    # Normalize whitespaces and newlines
    text = re.sub(r'\n+', '\n', text)
    text = re.sub(r'[ \t]+', ' ', text)
    
    return text.strip()

def parse_release_notes(xml_content):
    """
    Parses the Atom XML feed of BigQuery release notes and structures it.
    """
    # Parse XML
    root = ET.fromstring(xml_content)
    
    # Namespaces
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    
    for entry in root.findall('atom:entry', ns):
        title = entry.find('atom:title', ns)
        date_str = title.text.strip() if title is not None else "Unknown Date"
        
        updated_elem = entry.find('atom:updated', ns)
        updated_str = updated_elem.text.strip() if updated_elem is not None else ""
        
        link_elem = entry.find('atom:link', ns)
        link_url = link_elem.attrib.get('href', '') if link_elem is not None else ''
        
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ''
        
        # Parse individual release items within the entry
        # Each entry content is html with <h3>Type</h3> followed by contents.
        items = []
        
        # Regex to find <h3>Type</h3> followed by everything until the next <h3> or end of content
        pattern = r'<h3>(.*?)</h3>(.*?)(?=<h3>|$)'
        matches = re.findall(pattern, content_html, re.DOTALL)
        
        if matches:
            for match in matches:
                item_type = match[0].strip()
                item_html = match[1].strip()
                
                # Make sure relative links in html are absolute
                item_html = re.sub(r'href="/', 'href="https://docs.cloud.google.com/', item_html)
                
                # Clean up paragraph spacing slightly
                item_html = re.sub(r'\s+', ' ', item_html).strip()
                
                items.append({
                    "type": item_type,
                    "html": item_html,
                    "text": strip_html_tags(item_html)
                })
        else:
            # Fallback if no <h3> tags are found
            item_html = re.sub(r'href="/', 'href="https://docs.cloud.google.com/', content_html)
            items.append({
                "type": "General",
                "html": item_html.strip(),
                "text": strip_html_tags(item_html)
            })
            
        entries.append({
            "date": date_str,
            "updated": updated_str,
            "link": link_url,
            "items": items
        })
        
    return entries

def fetch_feed():
    """
    Fetches the BigQuery release notes Atom feed.
    """
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
    }
    response = requests.get(FEED_URL, headers=headers, timeout=15)
    response.raise_for_status()
    return response.content

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    if force_refresh or not cache["data"] or (current_time - cache["last_fetched"] > CACHE_DURATION_SECONDS):
        try:
            xml_content = fetch_feed()
            releases = parse_release_notes(xml_content)
            cache["data"] = releases
            cache["last_fetched"] = current_time
            return jsonify({
                "status": "success",
                "source": "live",
                "last_fetched": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache["last_fetched"])),
                "data": releases
            })
        except Exception as e:
            # Return cached data if available on error, otherwise return error
            if cache["data"]:
                return jsonify({
                    "status": "success",
                    "source": "cache_fallback_after_error",
                    "error": str(e),
                    "last_fetched": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache["last_fetched"])),
                    "data": cache["data"]
                })
            else:
                return jsonify({
                    "status": "error",
                    "message": f"Failed to fetch release notes: {str(e)}"
                }), 500
    
    return jsonify({
        "status": "success",
        "source": "cache",
        "last_fetched": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache["last_fetched"])),
        "data": cache["data"]
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
